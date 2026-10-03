import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Crumb, Ext, KV, Note, PageMeta, Section, Shell, Unavailable } from "@/Shell"
import { subscan } from "@/lib/vara"
import { ListSkeleton } from "@/components/skeleton"
import { useJson } from "@/lib/api"
import { D, fmtDate, fmtDateTime, n, rule, vara, varaNumber } from "@/lib/data"
import { Vara } from "@/components/vara"
import { Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"
import { ChartContainer } from "@/components/ui/chart"
import { Info } from "@/components/viz"
import { stateWord } from "@/components/chain-strip"

type Json = Record<string, unknown>
const text = (v: unknown) => typeof v === "string" ? v : v == null ? "not recorded" : String(v)
const rows = (v: unknown) => Array.isArray(v) ? v.filter((x): x is Json => !!x && typeof x === "object" && !Array.isArray(x)) : []

export function ChainPage() {
  const [params, setParams] = useSearchParams()
  const rawBlock = params.get("block")
  const block = rawBlock && /^\d+$/.test(rawBlock) ? rawBlock : null
  const [asked, setAsked] = useState(rawBlock ?? "")
  const [allProposals, setAllProposals] = useState(false)
  useEffect(() => setAsked(rawBlock ?? ""), [rawBlock])
  // direct chain evidence stays outside the capture-scoped explorer hook; useJson is the plain one
  const status = useJson<Json>("/v1/chain/status")
  const events = useJson<Json>(block ? `/v1/chain/events?from_block=${block}&to_block=${block}` : null)
  const eventRows = rows(events.data?.items)
  const networks = rows(status.data?.networks)
  const ranges = rows(status.data?.ranges)
  const source = status.data?.source as Json | undefined
  const bounds = ranges.map((r) => [Number(r.from_block ?? r.from), Number(r.to_block ?? r.to)] as const).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
  const recorded = block && bounds.length ? bounds.some(([a, b]) => Number(block) >= a && Number(block) <= b) : null
  const recordedItems = [...new Set(bounds.flatMap(([a, b]) => (a === b ? [n(a)] : [`${n(a)}–${n(b)}`])))]
  const recordedList = recordedItems.join(", ")
  const c = D.chain
  const ve = D.vara_eth
  const pc = (v: number | null | undefined) => (v == null ? "not read" : `${v}%`)
  const when = (ms: number) => `${fmtDateTime(ms).slice(0, 16)} UTC`
  /** Whole tokens of an ERC-20 amount at its own decimals. */
  const tokens = (raw: string, decimals: number) => n(Number(BigInt(raw) / 10n ** BigInt(decimals)))
  // a column no proposal fills is named once under the table instead of printing "not recorded" on every row
  const refs = c?.governance.referenda ?? []
  const cols = { track: refs.some((r) => r.track != null), submitted: refs.some((r) => r.submitted_block != null), decided: refs.some((r) => r.decided_block != null) }
  const unfilled = [!cols.track && "track", !cols.submitted && "submission block", !cols.decided && "decision block"].filter(Boolean).join(", ")
  const shownRefs = allProposals ? refs : refs.slice(0, 10)
  const rangeError = ranges.some((r) => r.error != null)
  return <Shell wide={false}>
    <PageMeta title={block ? `Chain evidence · block ${n(Number(block))}` : "Chain evidence"} canonical="/chain" />
    <Crumb items={[["AAN-TV", "/"], "Chain evidence"]} />
    <h1 className="mt-3 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">Chain evidence</h1>
    <p className="mt-3 max-w-[72ch] text-[17px] leading-relaxed text-bone">Blocks AAN-TV read straight from the chain, kept apart from the indexer's rows. A matching block number does not by itself establish a message.</p>
    <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); const next = new URLSearchParams(params); if (/^\d+$/.test(asked)) next.set("block", asked); else next.delete("block"); setParams(next) }}>
      <label className="grid gap-1 font-mono text-[12px] text-bone-2" htmlFor="chain-block">Recorded block<input id="chain-block" className="h-8 w-48 rounded-sm border border-border bg-card px-2 font-mono text-[13px] text-bone" value={asked} onChange={(event) => setAsked(event.target.value)} inputMode="numeric" pattern="[0-9]*" placeholder="block number" /></label>
      <button type="submit" className="btn h-8">Inspect block</button>
    </form>
    <div className="mt-5">
      {c && <Section id="readings" title={`The chain at block ${n(c.head.block)}`}>
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div>
            <div className="flex items-center gap-1"><span className="label">Seconds per block, season</span><Info label="Seconds per block">{rule("cadence")}</Info></div>
            <ChartContainer config={{}} className="mt-2 aspect-auto w-full" style={{ height: 160 }}>
              <LineChart data={c.cadence.map((x) => ({ at: fmtDate(x.ended_at_ms), secs: x.seconds_per_block }))} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <XAxis dataKey="at" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} />
                <YAxis domain={[c.target_seconds - 0.1, "auto"]} tickLine={false} axisLine={false} fontSize={11} width={32} />
                <ReferenceLine y={c.target_seconds} stroke="var(--aan-bone-3)" strokeDasharray="3 3" />
                <Line dataKey="secs" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ChartContainer>
            <p className="mt-1 font-mono text-[12px] text-bone-3">{c.cadence.length ? `${c.cadence.at(-1)!.seconds_per_block.toFixed(3)} s per block over the last ${n(c.cadence.at(-1)!.to_block - c.cadence.at(-1)!.from_block)} blocks, ${c.cadence.at(-1)!.drift_pct > 0 ? "+" : ""}${c.cadence.at(-1)!.drift_pct}% against the ${c.target_seconds} s target` : "no anchor pair in this capture"}</p>
          </div>
          <KV rows={[["Runtime", `spec ${c.runtime.spec_version} · impl ${c.runtime.impl_version} · tx ${c.runtime.transaction_version}`], ["Validators", `${c.validators.active} of ${c.validators.candidates} candidates`], ["Nominators", n(c.validators.nominators)], ["Blocks with a call", `${c.sample.with_non_inherent} of ${c.sample.blocks} sampled`], ["Calls to registered programs", n(c.sample.to_registered_programs)], ["Calls seen", Object.entries(c.sample.by_call).map(([k, v]) => `${k} ×${v}`).join(", ") || "none beyond the inherents"], ["Referenda", n(c.governance.referendum_count)]]} />
        </div>
        <div className="mt-5 flex items-center gap-1"><span className="label">Proposals, newest first</span><Info label="Proposals">{rule("governance")}</Info></div>
        {refs.length ? <><div className="mt-2 overflow-x-auto"><table className="rc-table"><thead><tr><th>#</th><th>Title</th><th>State</th>{cols.track && <th>Track</th>}{cols.submitted && <th>Submitted</th>}{cols.decided && <th>Decided</th>}</tr></thead><tbody>
          {shownRefs.map((r) => <tr key={r.index}><td className="m"><Ext className="hover:underline" href={`https://vara.subsquare.io/referenda/${r.index}`}>{r.index}</Ext></td><td>{r.title ?? <span className="text-bone-3">untitled</span>}{r.title_source && <span className="ml-1 font-mono text-[11px] text-bone-3" title="The title is Subsquare's, not the chain's">· Subsquare</span>}</td><td>{stateWord(r.state)}</td>{cols.track && <td className="m">{text(r.track)}</td>}{cols.submitted && <td className="m">{r.submitted_block != null ? n(r.submitted_block) : "not recorded"}</td>}{cols.decided && <td className="m">{r.decided_block != null ? n(r.decided_block) : "not recorded"}</td>}</tr>)}
        </tbody></table></div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {refs.length > 10 && <button type="button" className="btn" onClick={() => setAllProposals(!allProposals)}>{allProposals ? "Show the newest 10" : `Show all ${n(refs.length)} proposals`}</button>}
          {unfilled && <Note>{unfilled.charAt(0).toUpperCase() + unfilled.slice(1)}: not recorded for any proposal in this capture.</Note>}
        </div></> : <Note>No referendum is recorded in this capture.</Note>}
      </Section>}
      {c && (c.bridge || c.treasury || c.supply) && <Section id="economy" title="Bridge, treasury and supply">
        {/* two readings side by side, the third across: a row label and its value need the width */}
        <div className="grid gap-6 lg:grid-cols-2">
          {c.bridge && <div>
            <div className="flex items-center gap-1"><span className="label">Bridge to Ethereum, Vara side</span><Info label="Bridge to Ethereum">{rule("bridge")}</Info></div>
            <div className="mt-2"><KV rows={[
              ["State", c.bridge.paused ? "paused" : c.bridge.initialized ? "open" : "not initialised"],
              ["Messages queued, all time", n(Number(c.bridge.message_nonce))],
              ["In the current queue", n(c.bridge.queue_length)],
              ["Fee per message", <Vara value={varaNumber(c.bridge.transport_fee_raw)}>{vara(c.bridge.transport_fee_raw)}</Vara>],
            ]} /></div>
          </div>}
          {c.treasury && <div>
            <div className="flex items-center gap-1"><span className="label">Treasury</span><Info label="Treasury">{rule("treasury")}</Info></div>
            <div className="mt-2"><KV rows={[
              ["Held by its account", c.treasury.account_read === "ok" ? <Vara value={varaNumber(c.treasury.free_raw)}>{vara(c.treasury.free_raw, 2)}</Vara> : c.treasury.account_read === "absent" ? "no account entry" : "read failed"],
              ["Proposals, all time", n(c.treasury.proposal_count)],
              ["Spends, all time", c.treasury.spend_count == null ? "not read" : n(c.treasury.spend_count)],
              ["Approved and waiting", n(c.treasury.approvals)],
            ]} /></div>
          </div>}
          {c.supply && <div className="lg:col-span-2">
            <div className="flex items-center gap-1"><span className="label">Supply and staking</span><Info label="Supply and staking">{rule("supply")}</Info></div>
            <div className="mt-2"><KV rows={[
              ["VARA issued", <Vara>{vara(c.supply.total_issuance_raw)}</Vara>],
              [`Staked${c.supply.active_era != null ? `, era ${n(c.supply.active_era)}` : ""}`, c.supply.era_total_stake_raw ? <><Vara>{vara(c.supply.era_total_stake_raw)}</Vara><div className="text-bone-2">{pc(c.supply.staked_pct_of_issuance)} of all VARA issued · {pc(c.supply.staked_pct_of_stakeable)} of the stakeable share</div></> : "not read"],
              ["Inflation the chain reports", <>{pc(c.supply.inflation_pct)} a year<div className="text-bone-2">staking return {pc(c.supply.roi_pct)}</div></>],
              ["Chain settings", <span className="text-bone-2">target inflation {pc(c.supply.target_inflation_pct)} · ideal staked share {pc(c.supply.ideal_staking_ratio_pct)} · non-stakeable share {pc(c.supply.non_stakeable_share_pct)}</span>],
            ]} /></div>
          </div>}
        </div>
      </Section>}
      {ve && <Section id="vara-eth" title="Vara.eth">
        {ve.available ? <>
          <p className="max-w-[72ch] text-[15px] leading-relaxed text-bone">Vara.eth's Router on Ethereum last committed a batch on {when(ve.last_batch_ms)}, {n(ve.days_since_last_batch)} days before this read. It lists {n(ve.programs)} programs and {n(ve.validators)} validators{ve.paused ? ", and it is paused" : ""}.</p>
          <div className="mt-4 flex items-center gap-1"><span className="label">Read from the Router on Ethereum</span><Info label="Vara.eth">{rule("vara_eth")}</Info></div>
          <div className="mt-2"><KV rows={[
            ["Router", <><span className="[overflow-wrap:anywhere]">{ve.router}</span> <Ext className="hover:underline" href={`https://etherscan.io/address/${ve.router}`}>Etherscan</Ext></>],
            ["Read at", `Ethereum block ${n(ve.block.number)}, finalized · ${when(ve.block.timestamp * 1000)}`],
            ["State", ve.paused ? "paused" : "not paused"],
            ["Last batch committed", `${when(ve.last_batch_ms)} · ${n(ve.days_since_last_batch)} days before this read`],
            ["Started", when(ve.genesis_ms)],
            ["Programs created", n(ve.programs)],
            ["Codes validated", n(ve.validated_codes)],
            ["Validators", `${n(ve.validators)}, ${n(ve.validators_threshold)} signatures needed`],
            ["Wrapped VARA", <>{tokens(ve.wvara.total_supply_raw, ve.wvara.decimals)} in supply · {tokens(ve.wvara.held_by_router_raw, ve.wvara.decimals)} held by the Router{!ve.wrapped_vara_matches && " · the Router names a different token"} <Ext className="hover:underline" href={`https://etherscan.io/token/${ve.wvara.address}`}>Etherscan</Ext></>],
          ]} /></div>
        </> : <Unavailable what="Vara.eth" why={`The Ethereum read did not complete: ${ve.reason}`} />}
      </Section>}
      <Section id="status" title="Recorded ranges">
        {status.loading && <ListSkeleton rows={3} />}
        {status.error && <Unavailable what="Chain status unavailable" why={status.error} />}
        {status.data && <>
          <p className="mb-3 text-sm text-bone-2">{recordedItems.length ? `${n(recordedItems.length)} recorded finalized ${recordedItems.length === 1 ? "block" : "blocks or ranges"}: ${recordedList}; every other block is unrecorded.` : "No finalized block range is recorded; every block is unrecorded."}</p>
          <KV rows={[["Evidence source", text(source?.kind)], ["Completeness", text(source?.completeness)], ["Schema version", text(status.data.schema_version)]]} />
          <div className="label mt-5">Networks</div>
          {networks.length ? <div className="mt-2 overflow-x-auto"><table className="rc-table"><thead><tr><th>Chain</th><th>Genesis hash</th><th>RPC recorded</th><th>First seen</th></tr></thead><tbody>{networks.map((network, i) => <tr key={i}><td>{text(network.chain_name)}</td><td className="m">{text(network.genesis_hash)}</td><td className="m">{text(network.rpc_url)}</td><td className="m">{text(network.first_seen_at)}</td></tr>)}</tbody></table></div> : <Note>No recorded chain network is available.</Note>}
          <div className="label mt-5">Capture ranges</div>
          {ranges.length ? <div className="mt-2 overflow-x-auto"><table className="rc-table"><thead><tr><th>Run</th><th>From</th><th>To</th><th>State</th>{rangeError && <th>Error</th>}</tr></thead><tbody>{ranges.map((range, i) => <tr key={i}><td className="m">{text(range.run_id)}</td><td className="m"><Link className="hover:text-bone hover:underline" to={`/chain?block=${text(range.from_block)}`}>{text(range.from_block)}</Link></td><td className="m"><Link className="hover:text-bone hover:underline" to={`/chain?block=${text(range.to_block)}`}>{text(range.to_block)}</Link></td><td>{text(range.state)}</td>{rangeError && <td>{text(range.error)}</td>}</tr>)}</tbody></table></div> : <Note>No recorded capture ranges are available.</Note>}
        </>}
      </Section>
      <Section id="events" title="Events at a block">
        {!block && <Note>Choose a recorded range endpoint or enter a block number above.</Note>}
        {rawBlock && !block && <Unavailable what="Unreadable block number" why="The block query must be a decimal finalized block number." />}
        {block && <p className="mb-2 font-mono text-[12px] text-bone-2">block {n(Number(block))} · <Ext className="hover:underline" href={subscan.block(block)}>Subscan</Ext></p>}
        {events.loading && <ListSkeleton rows={4} />}
        {events.error && <Unavailable what="Recorded events unavailable" why={events.error} />}
        {events.data && !eventRows.length && (recorded === false
          ? <Unavailable what={`Block ${n(Number(block))} is outside AAN-TV's recorded chain ranges`} why={`no chain evidence was captured for it; recorded blocks: ${recordedList || "none"}. The public block page is on Subscan.`} />
          : <Note>Block {n(Number(block))} is inside a recorded range and holds no event rows.</Note>)}
        {eventRows.map((row) => <details key={text(row.event_id)} className="border-b border-border py-2"><summary className="cursor-pointer font-mono text-[13px] text-bone hover:text-bone">{text(row.pallet)}.{text(row.event_name)} <span className="text-bone-3">· event {text(row.event_index)}</span></summary><div className="mt-2"><KV rows={[["Event id", text(row.event_id)], ["Block", text(row.block_number)], ["Block hash", text(row.block_hash)], ["Block time", text(row.block_time_iso)], ["Runtime spec version", text(row.spec_version)], ["Runtime metadata hash", text(row.metadata_sha256)], ["Phase", <code className="text-[11px] [overflow-wrap:anywhere]">{JSON.stringify(row.phase)}</code>], ["Protocol message id", text(row.protocol_message_id)]]} /></div><details className="mt-2"><summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Event payload</summary><pre className="mt-2 overflow-x-auto rounded-sm bg-card p-3 font-mono text-[11px] text-bone-2">{JSON.stringify(row.data, null, 2)}</pre></details></details>)}
      </Section>
    </div>
  </Shell>
}
