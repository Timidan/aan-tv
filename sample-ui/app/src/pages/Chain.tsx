import { useState } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Moment, Sum } from "@/components/live"
import { Logo } from "@/components/Logo"
import { Coin } from "@/components/vara"
import { Messages } from "@/components/messages"
import { Beats } from "@/components/Tape"
import { Term } from "@/components/Term"
import { Eth, Find } from "@/components/waiting/parts"
import { span } from "@/components/waiting/words"
import { A, Button, Columns, Copy, Facts, Figure, Fold, NotRead, PageHead, Panel, Skeleton, Table, Unavailable, type Column } from "@/look"
import { useJson } from "@/lib/api"
import { D, about, dollars as inDollars, fmtDay, fmtMoment, momentTip, sumTip, n, plural, rule, vara, varaNumber, words } from "@/lib/data"
import { useLive, type Activity, type LiveMessage, type LiveStatus, type Rows, type VaraEth, type VotesPage } from "@/lib/live"
import { subscan, varaExplorer } from "@/lib/vara"
import { Locked, Services } from "./chain/panels"
import { useHeld } from "./treasury/parts"

type Json = Record<string, unknown>
type Anchor = readonly [block: number, ts: number]
const WEEK = 7 * 86_400_000, text = (v: unknown) => (v == null ? "not recorded" : typeof v === "object" ? JSON.stringify(v) : String(v)), dollars = (raw: string | null | undefined) => inDollars(varaNumber(raw ?? null))
const rowsOf = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Json => !!x && typeof x === "object" && !Array.isArray(x)) : [])
const c = D.chain, captured = D.vara_eth?.available ? D.vara_eth : null, sup = c?.supply
/** The live reading of Vara.eth in the shape of the daily one. */
const ethOf = (v: VaraEth) => ({ ...v, block: { number: v.ethereum_block, timestamp: v.ethereum_ts / 1000 }, wrapped_vara_matches: captured?.wrapped_vara_matches, wvara: { address: v.wvara, decimals: 12, total_supply_raw: v.wvara_total_supply_raw, held_by_router_raw: v.wvara_held_by_router_raw } })

/** What the Router wrote down on Ethereum, and in which blocks that was looked for. */
function RouterLogs({ v }: { v: VaraEth }) {
  if (v.scanned_from_block === null || v.scanned_to_block === null) return <NotRead what="What the Router reported on Ethereum" />
  const blocks = `Ethereum blocks ${n(v.scanned_from_block)} to ${n(v.scanned_to_block)}`
  return v.events.length ? <Fold summary={`${n(v.events.length)} ${v.events.length === 1 ? "entry" : "entries"} from the Router, read to Ethereum block ${n(v.scanned_to_block)}`}><ul className="lk-rows">{v.events.map((e) => <li key={`${e.tx_hash}${e.log_index}`}><A to={e.etherscan}>Ethereum block {n(e.block)}</A>{e.ts !== null && <Moment ts={e.ts}>{fmtMoment(e.ts)}</Moment>}</li>)}</ul></Fold>
    : <p>The Router reported nothing in {blocks}.</p>
}

/** Blocks whose time was read, oldest first, and the straight line between two of them. */
function clock(status: LiveStatus | null) {
  const cad = c?.cadence ?? [], anchors: Anchor[] = cad.length ? [[cad[0].from_block, cad[0].ended_at_ms - (cad[0].to_block - cad[0].from_block) * cad[0].seconds_per_block * 1000], ...cad.map((x): Anchor => [x.to_block, x.ended_at_ms])] : []
  if (status?.head && status.head_ts && anchors.length && status.head > anchors.at(-1)![0]) anchors.push([status.head, status.head_ts])
  const between = (x: number, from: 0 | 1) => {
    const i = anchors.findIndex((a) => a[from] >= x)
    if (i < 0 || (!i && anchors[0][from] !== x)) return null
    if (!i) return anchors[0][1 - from]
    const [a, b] = [anchors[i - 1], anchors[i]]
    return a[1 - from] + ((x - a[from]) / (b[from] - a[from])) * (b[1 - from] - a[1 - from])
  }
  return { anchors, blockAt: (ts: number) => between(ts, 1), timeOf: (block: number) => between(block, 0) }
}
/** Blocks added in each whole week, Monday to Monday, and how many short of the chain's own aim that is. */
function weeks({ anchors, blockAt }: ReturnType<typeof clock>, target: number): Column[] {
  if (anchors.length < 2) return []
  const out: Column[] = [], aim = WEEK / 1000 / target, monday = Date.UTC(2026, 0, 5)
  for (let t = monday + Math.ceil((anchors[0][1] - monday) / WEEK) * WEEK, end = anchors.at(-1)![1]; t < end; t += WEEK) {
    const to = Math.min(t + WEEK, end), added = Math.round(blockAt(to)! - blockAt(t)!), whole = to === t + WEEK, first = out.length === 0, day = new Date(t).getUTCDate()
    out.push({ label: `Week of ${fmtDay(t, true)}`, tick: first || day <= 7 ? fmtDay(t).split(" ")[1] : undefined, values: [added, whole ? Math.max(0, Math.round(aim - added)) : 0], partial: whole ? undefined : "so far", more: [["A block every", `about ${((to - t) / 1000 / added).toFixed(2)} seconds`]] })
  }
  return out
}

/** One block: what happened in it, as far as anybody here read it. */
function Block({ raw, head, first }: { raw: string; head: number | null; first: LiveStatus | null }) {
  const block = /^\d+$/.test(raw) ? Number(raw) : null, at = block === null ? null : `from=${block}&to=${block}`
  const messages = useLive<Rows<LiveMessage>>(at && `/messages?${at}&limit=100`), rest = useLive<Rows<Activity>>(at && `/activity?${at}`), events = useJson<Json>(block === null ? null : `/v1/chain/events?from_block=${block}&to_block=${block}`)
  const items = [...(messages.fresh ? messages.data?.items ?? [] : []), ...(rest.fresh ? rest.data?.items ?? [] : [])], read = !!messages.data?.read.length, recorded = rowsOf(events.data?.items), ts = items[0]?.ts ?? (block === first?.head ? first.head_ts : block === first?.first ? first.first_ts : null) ?? c?.cadence.find((x) => x.to_block === block)?.ended_at_ms ?? (recorded[0]?.block_time_iso ? Date.parse(String(recorded[0].block_time_iso)) : null), error = messages.error ?? rest.error
  if (block === null) return <Panel title="Block" id="events"><p>That is not a block number. A block number is digits only.</p></Panel>
  const ahead = head !== null && block > head
  return <Panel title={<span data-tip={ts != null && Number.isFinite(ts) ? momentTip(ts) : undefined}>Block {n(block)}</span>} id="events" aside={<span className="wt-line text-[15px]">{block > 0 && <Link className="lk-link" to={`/chain?block=${block - 1}#events`}>Before</Link>}{!ahead && <Link className="lk-link" to={`/chain?block=${block + 1}#events`}>After</Link>}</span>}>
    {ts != null && Number.isFinite(ts) && <p className="mb-3">Added on {fmtMoment(ts, true)}.</p>}
    {error ? <Unavailable what="What happened in this block" why={error} /> : !messages.data || !rest.data || !messages.fresh || !rest.fresh ? <Skeleton h={90} />
      : ahead ? <p>Vara has not reached this block yet. The newest is <A data-tip={first?.head_ts == null ? undefined : momentTip(first.head_ts)} to={`/chain?block=${head}#events`}>{n(head)}</A>{first?.block_ms ? `, so this one is about ${span((block - head) * first.block_ms)} away` : ""}.</p>
      : items.length ? <Messages items={items} label={`What happened in block ${n(block)}`} />
      : read ? <p>No program was used in this block, and nothing else that AAN-TV follows happened in it.</p>
      : <NotRead what="What happened in this block" why={first?.first && first.first_ts ? <>AAN-TV reads every block from <A data-tip={momentTip(first.first_ts)} to={`/chain?block=${first.first}#events`}>{n(first.first)}</A> on, starting <Moment ts={first.first_ts}>{fmtDay(first.first_ts, true)}</Moment>. The two sites below show this one.</> : "The two sites below show it."} />}
    <p className="wt-line mt-4 text-[15px]"><A to={varaExplorer.block(block)}><Coin named /> Vara Explorer</A><A to={subscan.block(block)}>Subscan</A></p>
    {events.error && <div className="mt-3"><Unavailable what="Recorded events of this block" why={events.error} /></div>}
    {recorded.length > 0 && <div className="mt-4"><Fold summary={`${plural(recorded.length, "recorded event")}`}><div className="wt-under">{recorded.map((e) => <Fold key={text(e.event_id)} summary={`${text(e.pallet)}.${text(e.event_name)}, event ${text(e.event_index)}`}>
      <Facts rows={[["Event id", text(e.event_id)], ["Block hash", text(e.block_hash)], ["Block time", e.block_time_iso ? fmtMoment(String(e.block_time_iso), true) : "not recorded"], ["Rules version", text(e.spec_version)], ["Metadata hash", text(e.metadata_sha256)], ["Phase", text(e.phase)], ["Message id", e.protocol_message_id == null ? "none" : <A to={`/message/${text(e.protocol_message_id)}`}>{text(e.protocol_message_id)}</A>]]} />
      <pre className="lk-code mt-3" tabIndex={0} aria-label="The whole record">{JSON.stringify(e.data ?? e, null, 2)}</pre>
    </Fold>)}</div></Fold></div>}
  </Panel>
}

/** The changes to the network's own rules, and the vote that ended last before each. */
function Upgrades({ status }: { status: LiveStatus | null }) {
  const read = useLive<Rows<Activity>>("/activity?kind=runtime"), votes = useLive<VotesPage>("/votes").data?.items.filter((v) => v.state === "passed" && v.calls?.some((x) => /^system\.(setCode|authorizeUpgrade)/.test(x)))
  if (!read.data) return read.error ? <Unavailable what="Network upgrades" why={read.error} /> : <Skeleton h={120} />
  const earliest = votes?.at(-1)?.ended_ts, version = status?.spec_version ?? c?.runtime.spec_version
  return <>
    {read.data.items.length > 0 && <ul className="lk-rows">{read.data.items.map((u) => { const vote = votes?.find((v) => v.ended_block !== null && v.ended_ts !== null && v.ended_block <= u.block && u.block - v.ended_block < 28_800); return (
      <li key={u.rev}><span><b data-tip={momentTip(u.ts)}>{fmtDay(u.ts, true)}</b>{vote ? <>, <span data-tip={`Vote ended\n${momentTip(vote.ended_ts!)}`}>{span(u.ts - vote.ended_ts!)}</span> after <Link className="lk-link" to={`/referenda/${vote.index}`}>vote {vote.index}</Link> passed</> : votes && ", with no vote known to have passed just before"}</span><Link className="num" data-tip={momentTip(u.ts)} to={`/chain?block=${u.block}#events`}>Block {n(u.block)}</Link></li>) })}</ul>}
    <p className="lk-note mt-3">{status?.first_ts != null && <>{read.data.items.length ? "No other" : "None"} since <Moment ts={status.first_ts}>{fmtDay(status.first_ts, true)}</Moment>, the first day AAN-TV read. </>}{version != null && `The network's rules are at version ${version}. `}{!!votes?.length && <>In all, {plural(votes.length, "vote")} to replace them {votes.length === 1 ? "has" : "have"} passed{earliest != null && <> since <Moment ts={earliest}>{fmtDay(earliest, true)}</Moment></>}. <A to={`/treasury?about=${encodeURIComponent("Rules of the chain")}#votes`}>See them</A></>}</p>
  </>
}

/** Is Vara keeping time, what is in one block, and who changed its rules. */
export function ChainPage() {
  const [params] = useSearchParams(), { hash } = useLocation(), go = useNavigate(), raw = params.get("block"), [typed, setTyped] = useState<string | null>(null), value = typed ?? raw ?? ""
  const live = useLive<LiveStatus>("/status", 60_000), status = live.data, evidence = useJson<Json>("/v1/chain/status"), networks = rowsOf(evidence.data?.networks), ranges = rowsOf(evidence.data?.ranges)
  const time = clock(status), cols = weeks(time, c?.target_seconds ?? 3), secs = c?.cadence.map((x) => x.seconds_per_block) ?? [], last = c?.cadence.at(-1), pace = status?.block_ms ? status.block_ms / 1000 : last?.seconds_per_block
  const has = useHeld(c?.treasury?.account_read === "ok" ? c.treasury.free_raw : null)
  const bad = value !== "" && !/^\d+$/.test(value) && "A block number is digits only."
  const router = useLive<VaraEth>("/vara-eth", 600_000).data, eth = router ? ethOf(router) : captured
  const wvara = (rawAmount: string) => n(Number(BigInt(rawAmount) / 10n ** BigInt(eth!.wvara.decimals)))

  return (
    <Shell>
      <PageMeta title={raw && /^\d+$/.test(raw) ? `Block ${n(Number(raw))}` : "Chain"} description="Whether Vara is keeping time, what is in any block, and network upgrades with the votes before them." canonical="/chain" />
      <PageHead title={status?.stale ? `No new block has been read since ${status.head_ts ? fmtMoment(status.head_ts) : "an unknown time"}.` : pace ? <>Vara adds a block every <span data-tip={`${pace} seconds per block on average`}>{pace.toFixed(2)} seconds</span>{c ? `. It aims for one every ${c.target_seconds}` : ""}.</> : live.error ? "Vara's pace could not be read just now." : <Skeleton w="min(100%, 24em)" h={36} />} />
      <form className="lk-filters wt-look" role="search" onSubmit={(e) => { e.preventDefault(); if (value && !bad) { setTyped(null); go(`/chain?block=${value}#events`) } }}>
        <Find digits label="Look up a block" hint="number" value={value} error={bad} onChange={(v) => { setTyped(v.replace(/[\s,]/g, "")); if (!v && raw) go("/chain") }} />
        <Button type="submit" size="small" className="h-10">Open</Button>
        {status?.head && <Link className="lk-link" data-tip={status.head_ts === null ? undefined : momentTip(status.head_ts)} to={`/chain?block=${status.head}#events`}>The newest, {n(status.head)}</Link>}
      </form>
      <div className="lk-grid">
        {raw !== null && <Block key={raw} raw={raw} head={status?.head ?? c?.head.block ?? null} first={status} />}
        <Beats aim={c?.target_seconds ?? 3} />
        <Panel title={<><Term word="block">Blocks</Term> added each week</>} id="readings" about="AAN-TV estimates weekly totals from the times recorded on blocks before and after each Monday." span={8}>
          {cols.length ? <Columns label="Blocks added each week" h={340} series={[{ name: "Added (estimate)" }, { name: `Missing (estimate), at one every ${c!.target_seconds} seconds`, color: "var(--pale)" }]} cols={cols} /> : <Unavailable what="Blocks added each week" why="No two blocks with a time are in this capture." />}
        </Panel>
        <div className="lk-stack" data-span={4}><Panel title="At the last count" aside={<span className="text-[14px] text-soft">{fmtMoment(D.capture.boundary)}</span>}>
          <ul className="lk-rows wt-now">
            {c && <>
              <li><span><Term word="validator">Validators</Term> chosen</span><span className="num">{n(c.validators.active)} <i>of {n(c.validators.candidates)} who asked</i></span></li>
              <li><span>People who named one</span><span className="num">{n(c.validators.nominators)}</span></li>
              <li><span>Blocks somebody used</span><span className="num">{c.sample.with_non_inherent} <i>of the last {c.sample.blocks}</i></span></li>
            </>}
          </ul>
        </Panel>
        <Panel title="Network upgrades" id="upgrades"><Upgrades status={status} /></Panel></div>
        <Services />
        {(sup || c?.treasury) && <Panel title="All the VARA there is" id="economy" aside={<A to="/staking">Staking</A>}>
          <div className="lk-figures wt-figures">
            {sup && <>
              <Figure name="Total VARA" about={<>This is all the VARA the network has issued.<br />{sumTip(sup.total_issuance_raw)}</>} note={dollars(sup.total_issuance_raw) && `about ${dollars(sup.total_issuance_raw)}`}>{`${about(varaNumber(sup.total_issuance_raw))} VARA`}</Figure>
              <Figure name="Staked" to="/staking" note={sup.era_total_stake_raw && sup.staked_pct_of_issuance != null && <span data-tip={`${sup.staked_pct_of_issuance}% of all VARA`}>{Math.round(sup.staked_pct_of_issuance)}% of all VARA</span>}>{sup.era_total_stake_raw ? <Sum value={sup.era_total_stake_raw}>{about(varaNumber(sup.era_total_stake_raw))}</Sum> : "Not read"}</Figure>
              {sup.inflation_pct != null && <Figure name="New VARA a year" about="This is the yearly increase as a share of all VARA.">{`${sup.inflation_pct}%`}</Figure>}
            </>}
            {c?.treasury && <Figure name={has.all === null ? "Ready to pay in the treasury" : "In the treasury"} to="/treasury" note={<>{has.raw !== null && inDollars(has.all ?? varaNumber(has.raw)) && <span data-tip={sumTip(has.balance ?? has.raw)}>about {inDollars(has.all ?? varaNumber(has.raw))}, </span>}{c.treasury.approvals ? `${plural(c.treasury.approvals, "payment")} waiting` : "no payment waiting"}</>}>{has.raw === null ? "Not read" : <Sum value={has.balance ?? has.raw}>{about(has.all ?? varaNumber(has.raw))}</Sum>}</Figure>}
          </div>
        </Panel>}
        <Locked issued={sup?.total_issuance_raw ?? null} />
        {(router || D.vara_eth || c?.bridge) && <Panel title={<>Vara.eth, programs that settle on <Logo of="Ethereum" /> Ethereum</>} id="vara-eth" about={eth && "These programs run on separate computers. Validators sign groups of results for Ethereum to store."} aside={<A to="/bridge">Bridge</A>}>
          {eth ? <>
            <div className="lk-figures wt-figures">
              <Figure name={`Programs (${eth.paused ? "paused on Ethereum" : "not paused"})`} about="This counts programs registered with Vara.eth.">{n(eth.programs)}</Figure>
              <Figure name="Without new results" note={`since ${fmtDay(eth.last_batch_ms, true)}`} about={<>This counts days since Ethereum last received results.<br />{momentTip(eth.last_batch_ms)}</>}>{plural(eth.days_since_last_batch, "day")}</Figure>
              <Figure name="Validators needed" about="This many validators must sign each group of results.">{n(eth.validators_threshold)}<i>of {n(eth.validators)}</i></Figure>
              <Figure name="VARA in its contract" note={`of ${wvara(eth.wvara.total_supply_raw)} on Ethereum`} about={<>The Vara.eth router holds {sumTip(eth.wvara.held_by_router_raw, "", eth.wvara.decimals)} of {sumTip(eth.wvara.total_supply_raw, "", eth.wvara.decimals)} WVARA on Ethereum.<br />{sumTip(eth.wvara.held_by_router_raw, "WVARA", eth.wvara.decimals)}</>}>{`${wvara(eth.wvara.held_by_router_raw)} VARA`}</Figure>
            </div>
            {router && <div className="mt-5"><RouterLogs v={router} /></div>}
            <div className="mt-5"><Fold summary="Addresses and readings"><Facts rows={[
              ["Read at", <Moment ts={eth.block.timestamp * 1000}>{fmtMoment(eth.block.timestamp * 1000)}, Ethereum block {n(eth.block.number)}</Moment>],
              ["Started", fmtMoment(eth.genesis_ms)], ["Last batch", fmtMoment(eth.last_batch_ms)], ["Codes validated", n(eth.validated_codes)],
              ["Router", <span key="r" className="wt-line"><Eth id={eth.router} whole /><Copy text={eth.router} label="Copy the address" /></span>],
              ["WVARA token", <span key="w" className="wt-line"><Eth id={eth.wvara.address} whole /><Copy text={eth.wvara.address} label="Copy the address" />{eth.wrapped_vara_matches === false && "The Router names a different one"}</span>],
            ]} /></Fold></div>
          </> : <Unavailable what="Vara.eth" why={D.vara_eth && !D.vara_eth.available ? D.vara_eth.reason : "It was not read in this capture."} />}
        </Panel>}
      </div>
      <div className="wt-folds">
        {c && <Fold summary="Every reading and how it is made"><div className="wt-under">
          <Facts rows={[
            secs.length > 0 && ["Seconds per block", `lowest ${Math.min(...secs).toFixed(3)}, mean ${(secs.reduce((a, v) => a + v, 0) / secs.length).toFixed(3)}, highest ${Math.max(...secs).toFixed(3)}, newest ${last!.seconds_per_block.toFixed(3)}, ${last!.drift_pct > 0 ? "+" : ""}${last!.drift_pct}% against the aim`],
            ["What was called", Object.entries(c.sample.by_call).map(([k, v]) => `${k}, ${v}`).join(" · ") || "nothing"], ["Calls to listed programs", n(c.sample.to_registered_programs)],
            sup && ["Staked, of what can be staked", sup.staked_pct_of_stakeable == null ? "not read" : `${sup.staked_pct_of_stakeable}%${sup.ideal_staking_ratio_pct != null ? `, where the chain aims for ${sup.ideal_staking_ratio_pct}%` : ""}`],
            sup?.non_stakeable_share_pct != null && ["Cannot be staked", `${sup.non_stakeable_share_pct}% of all VARA`],
            sup && ["New VARA a year", `${sup.inflation_pct ?? "not read"}%, where the chain aims for ${sup.target_inflation_pct ?? "not read"}%. Staking returns ${sup.roi_pct ?? "not read"}%`],
            sup?.active_era != null && ["Era", n(sup.active_era)], c.treasury && ["Shared fund", <>{c.treasury.free_raw ? <Sum value={c.treasury.free_raw}>{vara(c.treasury.free_raw, 2)}</Sum> : "not read"}, {c.treasury.spend_count == null ? "payments not read" : `${plural(c.treasury.spend_count, "payment")} recorded, all time`}</>],
            c.bridge && ["Bridge on Vara", <>{c.bridge.paused ? "Paused" : c.bridge.initialized ? "Open" : "Not started"}, {n(c.bridge.queue_length)} in the queue, {n(Number(c.bridge.message_nonce))} queued in all, a fee of <Sum value={c.bridge.transport_fee_raw}>{vara(c.bridge.transport_fee_raw)}</Sum></>],
          ]} />
          {(["cadence", "governance", "treasury", "supply", "bridge", "vara_eth"] as const).map((k) => rule(k) && <p key={k} className="lk-note">{rule(k).replace("; the drift", ". The drift").replace("referendum counter", "vote count")}</p>)}
        </div></Fold>}
        <div id="status"><Fold summary="Blocks recorded whole" open={hash === "#status"}>
          {evidence.error ? <Unavailable what="Recorded blocks" why={evidence.error} /> : !evidence.data ? <Skeleton h={60} /> : !ranges.length ? <p>No block has been recorded with all its events yet.</p> : <div className="wt-under">
            <p className="lk-note">These records come directly from an archive node and are kept separately. Blocks outside these ranges were not recorded.</p>
            <Table label="Recorded blocks" rows={ranges} rowKey={(r) => `${text(r.run_id)}${text(r.from_block)}`} top={15} cols={[
              { head: "Blocks", by: (r) => Number(r.from_block), cell: (r) => [...new Set([Number(r.from_block), Number(r.to_block)])].map((b, i) => <span key={b}>{i > 0 && " to "}<Link to={`/chain?block=${b}#events`}>{n(b)}</Link></span>) },
              { head: "State", cell: (r) => words(text(r.state)) }, { head: "Error", wide: true, cell: (r) => (r.error == null ? "None" : text(r.error)) }, { head: "Run", tip: "The ID of the recording that covered these blocks.", wide: true, cell: (r) => text(r.run_id) },
            ]} />
            <Facts rows={networks.flatMap((x): [string, string][] => [["Chain", text(x.chain_name)], ["Genesis hash", text(x.genesis_hash)], ["Read through", text(x.rpc_url)], ["First read", fmtMoment(text(x.first_seen_at))]])} />
          </div>}
        </Fold></div>
      </div>
    </Shell>
  )
}
