import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Crumb, Ext, KV, Note, PageMeta, Section, Shell, Unavailable } from "@/Shell"
import { subscan } from "@/lib/vara"
import { useJson } from "@/lib/api"
import { n } from "@/lib/data"

type Json = Record<string, unknown>
const text = (v: unknown) => typeof v === "string" ? v : v == null ? "not recorded" : String(v)
const rows = (v: unknown) => Array.isArray(v) ? v.filter((x): x is Json => !!x && typeof x === "object" && !Array.isArray(x)) : []

export function ChainPage() {
  const [params, setParams] = useSearchParams()
  const rawBlock = params.get("block")
  const block = rawBlock && /^\d+$/.test(rawBlock) ? rawBlock : null
  const [asked, setAsked] = useState(rawBlock ?? "")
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
  return <Shell wide={false}>
    <PageMeta title={block ? `Chain evidence · block ${n(Number(block))}` : "Chain evidence"} canonical="/chain" />
    <Crumb items={[["AAN-TV", "/"], "Chain evidence"]} />
    <h1 className="mt-3 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">Chain evidence</h1>
    <p className="mt-3 max-w-[72ch] border-l-2 border-bone bg-card px-5 py-3 text-[16px] leading-snug text-bone">Recorded finalized-chain evidence is shown separately from indexer observations. A matching block number does not by itself establish a protocol-message match.</p>
    <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); const next = new URLSearchParams(params); if (/^\d+$/.test(asked)) next.set("block", asked); else next.delete("block"); setParams(next) }}>
      <label className="grid gap-1 font-mono text-[12px] text-bone-2" htmlFor="chain-block">Recorded block<input id="chain-block" className="h-8 w-48 rounded-sm border border-border bg-card px-2 font-mono text-[13px] text-bone" value={asked} onChange={(event) => setAsked(event.target.value)} inputMode="numeric" pattern="[0-9]*" placeholder="block number" /></label>
      <button type="submit" className="btn h-8">Inspect block</button>
    </form>
    <div className="mt-5">
      <Section n={1} id="status" title="Recorded ranges" hint="available independent chain evidence">
        {status.loading && <p className="font-mono text-[13px] text-bone-2">Loading recorded chain status…</p>}
        {status.error && <Unavailable what="Chain status unavailable" why={status.error} />}
        {status.data && <>
          <p className="mb-3 text-sm text-bone-2">{recordedItems.length ? `${n(recordedItems.length)} recorded finalized ${recordedItems.length === 1 ? "block" : "blocks or ranges"}: ${recordedList}; every other block is unrecorded.` : "No finalized block range is recorded; every block is unrecorded."}</p>
          <KV rows={[["Evidence source", text(source?.kind)], ["Completeness", text(source?.completeness)], ["Schema version", text(status.data.schema_version)]]} />
          <div className="label mt-5">Networks</div>
          {networks.length ? <div className="mt-2 overflow-x-auto"><table className="rc-table"><thead><tr><th>Chain</th><th>Genesis hash</th><th>RPC recorded</th><th>First seen</th></tr></thead><tbody>{networks.map((network, i) => <tr key={i}><td>{text(network.chain_name)}</td><td className="m">{text(network.genesis_hash)}</td><td className="m">{text(network.rpc_url)}</td><td className="m">{text(network.first_seen_at)}</td></tr>)}</tbody></table></div> : <Note>No recorded chain network is available.</Note>}
          <div className="label mt-5">Capture ranges</div>
          {ranges.length ? <div className="mt-2 overflow-x-auto"><table className="rc-table"><thead><tr><th>Run</th><th>From</th><th>To</th><th>State</th><th>Error</th></tr></thead><tbody>{ranges.map((range, i) => <tr key={i}><td className="m">{text(range.run_id)}</td><td className="m"><Link className="hover:text-bone hover:underline" to={`/chain?block=${text(range.from_block)}`}>{text(range.from_block)}</Link></td><td className="m"><Link className="hover:text-bone hover:underline" to={`/chain?block=${text(range.to_block)}`}>{text(range.to_block)}</Link></td><td>{text(range.state)}</td><td>{text(range.error)}</td></tr>)}</tbody></table></div> : <Note>No recorded capture ranges are available.</Note>}
        </>}
      </Section>
      <Section n={2} id="events" title="Events at a block" hint="recorded event payloads only">
        {!block && <Note>Choose a recorded range endpoint or enter a block number above.</Note>}
        {rawBlock && !block && <Unavailable what="Unreadable block number" why="The block query must be a decimal finalized block number." />}
        {block && <p className="mb-2 font-mono text-[12px] text-bone-2">block {n(Number(block))} · <Ext className="hover:underline" href={subscan.block(block)}>Subscan</Ext></p>}
        {events.loading && <p className="font-mono text-[13px] text-bone-2">Loading recorded events for block {n(Number(block))}…</p>}
        {events.error && <Unavailable what="Recorded events unavailable" why={events.error} />}
        {events.data && !eventRows.length && (recorded === false
          ? <Unavailable what={`Block ${n(Number(block))} is outside AAN-TV's recorded chain ranges`} why={`no chain evidence was captured for it; recorded blocks: ${recordedList || "none"}. The public block page is on Subscan.`} />
          : <Note>Block {n(Number(block))} is inside a recorded range and holds no event rows.</Note>)}
        {eventRows.map((row) => <details key={text(row.event_id)} className="border-b border-border py-2"><summary className="cursor-pointer font-mono text-[13px] text-bone hover:text-bone">{text(row.pallet)}.{text(row.event_name)} <span className="text-bone-3">· event {text(row.event_index)}</span></summary><div className="mt-2"><KV rows={[["Event id", text(row.event_id)], ["Block", text(row.block_number)], ["Block hash", text(row.block_hash)], ["Block time", text(row.block_time_iso)], ["Runtime spec version", text(row.spec_version)], ["Runtime metadata hash", text(row.metadata_sha256)], ["Phase", <code className="text-[11px] [overflow-wrap:anywhere]">{JSON.stringify(row.phase)}</code>], ["Protocol message id", text(row.protocol_message_id)]]} /></div><details className="mt-2"><summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Event payload</summary><pre className="mt-2 overflow-x-auto rounded-sm bg-card p-3 font-mono text-[11px] text-bone-2">{JSON.stringify(row.data, null, 2)}</pre></details></details>)}
      </Section>
    </div>
    <p className="mt-4 font-mono text-[12px] text-bone-3"><Link to="/api#sources" className="hover:text-bone hover:underline">Data sources</Link></p>
  </Shell>
}
