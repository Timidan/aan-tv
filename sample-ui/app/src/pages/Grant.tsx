import { useState } from "react"
import { Link, useParams } from "react-router"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { Sum as Rounded } from "@/components/live"
import { headline } from "@/components/vara"
import { Party } from "@/components/between"
import { A, Button, Choice, Facts, Figure, PageHead, Panel, Skeleton, Table, Unavailable, Word, Zero } from "@/look"
import { away, explorerUrl } from "@/lib/api"
import { n, plural, sumTip, varaNumber } from "@/lib/data"
import { STATUS_WORD, useGrant, type GrantPayload, type SpendStatus, type TimelineEntry } from "@/lib/treasury"
import { subsquare, varaExplorer } from "@/lib/vara"
import { Block, Exact, NOT, Needs, Read, Steps, ahead, decides, Sum, Who, dateTip, day, dollars, hexOf, kindOfVote, nameOfAccount, timeOf, titled, useVotes, type Vote } from "./treasury/parts"
import { grantHead, type End } from "./treasury/say"

/** Where an entry of the record can be looked up, by the shape of its reference. */
function refHref(e: TimelineEntry) {
  const ref = e.explorer_ref
  if (ref && /^\d+-\d+$/.test(ref)) { const [b, i] = ref.split("-"); return varaExplorer.extrinsic(b!, Number(i)) }
  if (ref && /^\d+$/.test(ref)) return varaExplorer.block(ref)
  if (ref && /^0x[0-9a-fA-F]{64}$/.test(ref)) return e.kind === "message" ? varaExplorer.message(ref) : varaExplorer.program(ref)
  return e.block != null ? varaExplorer.block(e.block) : null
}
const web = (url: string) => (/^https?:\/\//.test(url) ? <A to={url}>{url.replace(/^https?:\/\/(www\.)?/, "")}</A> : url)
const AFTER: Record<End, SpendStatus> = { passed: "approved", failed: "rejected", never: "timed_out", stopped: "cancelled", unknown: "unknown" }

/** Whose word a declaration is. A good signature of some other wallet is not the receiver's. */
function Signed({ g }: { g: GrantPayload["grant"] }) {
  const state = g.declaration_signature_status
  if (!state) return null
  return <li>{g.declaration_verified ? <><b>Signed</b> by the wallet the payment is for</> : state === "invalid" ? <><Word tone="failed">Signature does not match</Word> these details</> : state === "verified" ? <><b>Signed by another wallet</b>, not the one the payment is for</> : <><b>Not signed</b> by the wallet the payment is for</>}</li>
}

/** Everything dated on this payment: the chain's own events, and what the receiver said. */
function Events({ data }: { data: GrantPayload }) {
  const [show, setShow] = useState("all"), pay = data.grant.payout_block
  const rows = data.timeline.map((e, i) => ({ e, i, group: e.kind === "declaration" ? "said" : pay != null && e.block != null && e.block > pay ? "after" : "before" })), shown = rows.filter((r) => show === "all" || r.group === show), many = (g: string) => rows.filter((r) => r.group === g).length
  const options: [string, string][] = [["all", "All"], ...([["before", "Before"], ["after", "After"], ["said", "Their words"]] as [string, string][]).filter(([g]) => many(g))]
  return (
    <Panel title="Day by day" aside={options.length > 2 && <Choice label="Which entries" options={options} value={show} onChange={setShow} />}>
      {!rows.length ? <Zero>dated entries</Zero> : <Table label="Entries of this payment" rows={shown} rowKey={(r) => String(r.i)} top={10} cols={[
        { head: "What", cell: ({ e }) => { const to = e.explorer_ref?.startsWith("/") ? e.explorer_ref : null, href = refHref(e); return <span>{to ? <Link to={to}>{e.label}</Link> : href ? <A to={href}>{e.label}</A> : e.label}{e.detail && !/^(ref|spend|proposal)-\d+$/.test(e.detail) && <small className="block text-[14px] text-soft">{/^0x[0-9a-f]{64}$/i.test(e.detail) ? <Link to={`/programs/${e.detail}`}><Party id={e.detail as `0x${string}`} asProgram /></Link> : e.detail}</small>}</span> } },
        { head: "When", by: ({ e }) => e.ts ? Date.parse(e.ts) : timeOf(e.block) ?? -1, width: "20%", num: true, cell: ({ e }) => { const ts = e.ts ? Date.parse(e.ts) : timeOf(e.block); return ts == null ? "not recorded" : <span data-tip={dateTip(ts, !e.ts)}>{!e.ts && "about "}{day(ts)}</span> } },
        { head: "In block", by: ({ e }) => e.block ?? -1, width: "20%", num: true, cell: ({ e }) => (e.block != null ? <Link data-tip={dateTip(e.ts ? Date.parse(e.ts) : timeOf(e.block), !e.ts)} to={`/chain?block=${e.block}`}>{n(e.block)}</Link> : <span className="text-soft">none</span>) },
      ]} />}
    </Panel>
  )
}

function One({ data, v, fallback, live }: { data: GrantPayload; v: Vote | undefined; fallback: boolean; live: ReturnType<typeof useVotes> }) {
  const g = data.grant, status = g.status !== "deciding" || v?.stage ? g.status : v?.end ? AFTER[v.end] : "unknown", open = status === "deciding", sum = g.amount_raw === null ? null : varaNumber(g.amount_raw), o = g.post_payout_observed, vote = g.referendum_index
  const paid = day(timeOf(g.payout_block)), last = day(timeOf(o?.last_activity_block)), left = v && decides(v) ? v.left : null, title = titled(g.title), who = nameOfAccount(g.beneficiary), head = grantHead({ status, sum, to: who, day: timeOf(g.payout_block), left }), said = g.declared_programs.length > 0 || !!g.declared_repo || !!g.declared_url
  return <>
    <PageMeta title={title ?? `Payment ${g.id}`} description={head} canonical={`/grants/${g.id}`} />
    <Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], g.kind === "referendum_spend" ? `Payment of vote ${g.index}` : `${g.kind === "proposal" ? "Proposal" : "Payment"} ${g.index}`]} />
    <PageHead title={<span data-tip={[g.amount_raw && sumTip(g.amount_raw), status === "paid" ? dateTip(timeOf(g.payout_block)) : open && left && dateTip(v?.until)].filter(Boolean).join("\n") || undefined}>{who && g.beneficiary && head.includes(who) ? <>{headline(head.split(who)[0])}<A to={`/address/${hexOf(g.beneficiary)}`}>{who}</A>{headline(head.split(who)[1])}</> : headline(head)}</span>} sub={title ?? (open ? "If the vote passes, the treasury pays it." : undefined)} aside={vote !== null && <Button to={`/referenda/${vote}`} kind={open ? "lead" : undefined}>{open ? "See the vote" : `Vote ${vote}`}</Button>} />
    <div className="lk-grid tr">
      {fallback && <Unavailable what="The full record of this payment did not answer. Its amount and whom it is for may be missing below." />}
      <Panel title="The request" span={7}>
        <div className="lk-figures">
          <Figure name="VARA asked for" to={vote !== null ? `/referenda/${vote}` : undefined} note={sum !== null && <span data-tip={sumTip(g.amount_raw!)}>{dollars(sum)}</span>}>{sum === null ? fallback ? "Not read" : "Not recorded" : <Rounded value={g.amount_raw!}>{n(sum)}</Rounded>}</Figure>
          <Figure name={status === "paid" ? "Paid" : "Paid so far"} to={g.payout_block !== null ? `/chain?block=${g.payout_block}` : undefined} note={status === "paid" ? o?.days_since_payout != null && `${plural(o.days_since_payout, "day")} before this reading` : undefined}>{status === "paid" ? paid ? <span data-tip={dateTip(timeOf(g.payout_block))}>about {paid}</span> : "Yes" : status === "unknown" ? "Not read" : "Nothing"}</Figure>
          <Figure name="Earlier payments" about={<>This counts earlier treasury payments to the same recipient.{!fallback && g.prior_treasury_count > 0 && <><br />{sumTip(g.prior_treasury_raw)}</>}</>} note={!fallback && g.prior_treasury_count > 0 && `${n(varaNumber(g.prior_treasury_raw))} VARA`}>{fallback ? "Not read" : g.prior_treasury_count || "None"}</Figure>
        </div>
        <ul className="tr-words mt-6">
          <li className="flex flex-wrap items-center gap-x-2">For <Who id={g.beneficiary} /></li>
          {data.referendum?.proposer && data.referendum.proposer !== g.beneficiary && <li className="flex flex-wrap items-center gap-x-2">Asked by <Who id={data.referendum.proposer} /></li>}
        </ul>
      </Panel>
      <Panel title={open ? "The vote on it" : "How it went"} span={5}>
        {open && v && <div className="mb-5"><Needs v={v} />{v.passes !== null && <p className="mt-3">{v.passes ? <b>Would pass so far</b> : "Would not pass so far"}</p>}</div>}
        <Steps rows={[
          { name: "Asked", estimated: true, ts: timeOf(g.submitted_block), block: g.submitted_block },
          open && v && ahead(v),
          !open && g.decided_block !== null && { name: ["rejected", "timed_out", "cancelled"].includes(status) ? STATUS_WORD[status] : "Approved", estimated: true, ts: timeOf(g.decided_block), block: g.decided_block },
          status === "approved" && g.expire_at_block !== null && { name: "Can be collected until", estimated: true, ts: timeOf(g.expire_at_block), block: g.expire_at_block, when: "ahead" },
          status === "expired" && g.expire_at_block !== null && { name: "Not collected by", estimated: true, ts: timeOf(g.expire_at_block), block: g.expire_at_block, when: "now" },
          g.payout_block !== null && { name: "Paid", estimated: true, ts: timeOf(g.payout_block), block: g.payout_block, when: "now" },
        ]} />
      </Panel>
      {status === "paid" && <Panel title="On Vara since the payment" about="Activity on Vara alone cannot show whether the work was done." span={7}>
        {!o ? <Unavailable what="What happened since" why="It was not read." /> : <>
          <div className="lk-figures">
            <Figure name="Entries by their programs" about="These are entries Vara recorded for the programs the recipient named.">{n(o.program_events)}</Figure><Figure name="Messages to them" about="These messages went to the programs the recipient named.">{n(o.messages_to_declared_programs)}</Figure>
            <Figure name="Sent by the wallet" about="This counts transactions the recipient signed after payment.">{o.beneficiary_nonce_delta === null ? "Not read" : n(o.beneficiary_nonce_delta)}</Figure><Figure name="Last seen" to={o.last_activity_block === null ? undefined : `/chain?block=${o.last_activity_block}`}>{o.last_activity_block === null ? "Never" : last ? <span data-tip={dateTip(timeOf(o.last_activity_block))}>about {last}</span> : `block ${n(o.last_activity_block)}`}</Figure>
          </div>
        </>}
      </Panel>}
      <Panel title="What they said they would build" span={status === "paid" ? 5 : undefined}>
        {!said ? <p className="text-soft">{fallback ? "Not read." : "Nothing was named."}</p> : <ul className="tr-words">
          {g.declared_programs.map((p) => <li key={p}><Link to={`/programs/${p}`} className="hover:underline underline-offset-4"><Party id={p} asProgram /></Link></li>)}
          {g.declared_repo && <li>Code: {web(g.declared_repo)}</li>}{g.declared_url && <li>Page: {web(g.declared_url)}</li>}
          <Signed g={g} />
        </ul>}
      </Panel>
      {data.timeline.some((e) => !["submitted", "decided", "payout"].includes(e.kind)) && <Events data={data} />}
    </div>
    {open && <Read of={live} />}
    <Exact limits={data.limitations}><Facts rows={[
      ["Number", g.id], ["Kind of vote", kindOfVote({ name: g.track_name, track_id: g.track_id })], ["Its name on the chain", <>{g.track_name?.replaceAll("_", " ") ?? NOT}{g.track_id != null && `, track ${g.track_id}`}</>], ["State", <Word>{status === "deciding" ? "Vote open" : STATUS_WORD[status]}</Word>], g.amount_raw !== null && ["Amount", <Sum raw={g.amount_raw} />],
      !!title && g.title_source && ["Title from", "Subsquare"],
      g.submitted_block !== null && ["Asked in block", <Block b={g.submitted_block} />], g.decided_block !== null && ["Decided in block", <Block b={g.decided_block} />], g.payout_block !== null && ["Paid in block", <Block b={g.payout_block} />],
      g.valid_from_block !== null && ["Can be collected from block", <A data-tip={dateTip(timeOf(g.valid_from_block))} to={`/chain?block=${g.valid_from_block}`}>{n(g.valid_from_block)}</A>], g.expire_at_block !== null && ["Can be collected until block", <A data-tip={dateTip(timeOf(g.expire_at_block))} to={`/chain?block=${g.expire_at_block}`}>{n(g.expire_at_block)}</A>], o?.last_activity_block != null && ["Last activity in block", <Block b={o.last_activity_block} />],
      ["Read at block", <Block b={data.finalized_block} />], vote !== null && ["The vote elsewhere", <><A to={subsquare.referendum(vote)}>Subsquare</A> or <A to={varaExplorer.referendum(vote)}>Vara Explorer</A></>],
      ["Source files", <A to={location.origin + explorerUrl("/download/inputs.tar.gz")}>What was read, and the script that reads it</A>], ["Something missing or wrong", <A to="/api#corrections">Name a program or report a mistake</A>],
    ]} /></Exact>
  </>
}

export function GrantPage() {
  const { id = "" } = useParams(), { data, loading, error, fallback } = useGrant(id), live = useVotes(data?.referendum ? [data.referendum] : undefined)
  return (
    <Shell>
      {data && !live.loading ? <One data={data} v={live.votes.find((v) => v.index === data.grant.referendum_index)} fallback={fallback} live={live} /> : <>
        <PageMeta title={`Payment ${id}`} noindex /><Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], `Payment ${id}`]} />
        {loading || live.loading ? <><PageHead title={<Skeleton w="min(100%, 24em)" h={36} />} /><div className="lk-grid"><Panel title="The request" span={7}><Skeleton h={210} /></Panel><Panel title="How it went" span={5}><Skeleton h={210} /></Panel></div></>
          : <><PageHead title={away(error) ? "This payment could not be read just now." : "This payment is not in the record."} aside={<Button to="/treasury">The treasury</Button>} />{away(error) && <Unavailable what="The record of payments" why={error} />}</>}
      </>}
    </Shell>
  )
}
