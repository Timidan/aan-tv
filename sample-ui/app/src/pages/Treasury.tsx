import { Link, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Sum } from "@/components/live"
import { headline } from "@/components/vara"
import { STATES } from "@/lib/plain"
import { Term } from "@/components/Term"
import { Party } from "@/components/between"
import { A, Button, Copy, Facts, Figure, Meter, PageHead, Panel, Skeleton, Table, Unavailable, Zero } from "@/look"
import { CAPTURE_ID, explorerUrl } from "@/lib/api"
import { Find } from "@/components/waiting/parts"
import { span } from "@/components/waiting/words"
import { D, fmtDay, fmtTime, handleOf, n, plural, sumTip, varaNumber } from "@/lib/data"
import { useTreasury, type SpendStatus, type TreasuryPayload, type TreasurySpendItem, type TreasuryTrackSummary } from "@/lib/treasury"
import { varaExplorer } from "@/lib/vara"
import { Block, Exact, NOT, Reaches, Read, Result, Scale, Who, dateTip, day, decides, hexOf, kindOfVote, nameOfAccount, timeOf, useHeld, useVotes, type Vote } from "./treasury/parts"
import { WhatIf, type Ask } from "./treasury/WhatIf"
import { END, STAGE, fundHead, pct, type End } from "./treasury/say"

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const PAID: Record<SpendStatus, string> = { deciding: "Vote open", approved: "Not paid yet", paid: "Paid", expired: "Not collected", rejected: "Not passed", cancelled: "Stopped", timed_out: "Dropped", unknown: "Not recorded" }
const nameOf = (s: TreasurySpendItem) => (s.kind === "spend" ? `Payment ${s.index}` : s.kind === "proposal" ? `Proposal ${s.index}` : `Vote ${s.index}`)

const asksFor = (v: Vote) => v.title ?? (v.raw ? `Pay ${n(varaNumber(v.raw))} VARA` : v.what ? cap(v.what) : `Vote ${v.index}`)
const Named = ({ v }: { v: Vote }) => <><Link to={`/referenda/${v.index}`} data-tip={v.raw && !v.title ? sumTip(v.raw) : undefined}>{headline(asksFor(v))}</Link><small className="block text-[14px] text-soft">{!v.x && !v.what && !v.title ? "What it asked was not read" : <><Link to={`/referenda/${v.index}`}>Vote {v.index}</Link>{v.raw && v.to && <>, for <A to={`/address/${v.to}`}>{handleOf(v.to)}</A></>}{v.x && !v.what && (v.x.calls ? ", what it asked is no longer on the chain" : ", what it asked could not be decoded")}</>}</small></>

function Open({ votes, read }: { votes: Vote[]; read: boolean }) {
  return (
    <Panel title={<><Term word="referendum">Votes</Term> open now</>} span={read ? 8 : undefined} id="floor" about="“In favour” excludes abstentions. “Behind it” counts VARA that voted yes or abstained, once per VARA.">
      {!votes.length ? read ? <Zero>votes open</Zero> : <Unavailable what="Which votes are open" /> : <Table label="Votes open now" rows={[...votes].sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity))} rowKey={(v) => String(v.index)} cols={[
        { head: "What it would do", by: (v) => v.index, cell: (v) => <Named v={v} /> },
        { head: "In favour", tip: "The share of votes for the proposal among votes for and against, counting locks.", by: (v) => v.yes ?? -1, width: "18%", wide: true, cell: (v) => <Reaches v={v} of="approval" /> },
        { head: "Behind it", tip: "The share of all VARA that can vote used to vote yes or abstain, without extra weight for locks.", by: (v) => v.behind ?? -1, width: "18%", wide: true, cell: (v) => <Reaches v={v} of="support" /> },
        { head: "So far", tip: "The stage of the vote or how it would end if the votes stayed the same.", width: "16%", cell: (v) => (v.passes === null ? <span data-tip={STATES[STAGE[v.stage!]]}>{STAGE[v.stage!]}</span> : v.passes ? <b>Would pass</b> : <span className="max-md:whitespace-nowrap">Would not pass</span>) },
        { head: "Closes", by: (v) => v.until ?? Infinity, num: true, width: "13%", cell: (v) => <span data-tip={dateTip(v.until)}>{v.left ? `in about ${v.left}` : v.until ? "now" : "no date yet"}{v.until && !decides(v) && <small className="block text-[14px] text-soft">{v.stage === "deposit" ? "if nobody pays" : "deciding begins"}</small>}</span> },
      ]} />}
    </Panel>
  )
}

/** What the votes were about, counted from what each would do. */
function About({ votes, pick }: { votes: Vote[]; pick: (about: string) => void }) {
  const kinds = [...new Set(votes.map((v) => v.about))].map((about) => ({ about, of: votes.filter((v) => v.about === about) })).sort((a, b) => b.of.length - a.of.length), most = kinds[0]?.of.length ?? 1
  return (
    <Panel title="What the votes are about" span={4} id="tracks">
      {!kinds.length ? <Unavailable what="What the votes are about" /> : <Table label="Votes by what they are about" rows={kinds} rowKey={(k) => k.about} top={6} every={plural(kinds.length, "subject")} cols={[
        { head: "About", cell: (k) => <button type="button" onClick={() => pick(k.about)}>{k.about}</button> },
        { head: "Votes", by: (k) => k.of.length, wide: true, width: "38%", cell: (k) => <Meter value={k.of.length} most={most} width={20}>{n(k.of.length)}</Meter> },
      ]} />}
    </Panel>
  )
}

/** The chain's own kinds of vote and the rules of each. */
const Kinds = ({ tracks, votes, whole }: { tracks: TreasuryTrackSummary[]; votes: Vote[]; whole: boolean }) => <Table label="Kinds of vote on the chain" rows={tracks} rowKey={(k) => String(k.track_id)} top={20} cols={[
  { head: "Kind of vote", by: (k) => k.track_id, cell: (k) => <span>{kindOfVote(k)}<small className="block text-[14px] text-soft">{k.name.replaceAll("_", " ")}, track {k.track_id}</small></span> },
  { head: "Votes", by: (k) => votes.filter((v) => v.track === k.name).length, num: true, cell: (k) => n(votes.filter((v) => v.track === k.name).length) }, { head: "Open now", by: (k) => votes.filter((v) => v.track === k.name && v.stage).length, num: true, wide: true, cell: (k) => n(votes.filter((v) => v.track === k.name && v.stage).length) },
  { head: "Payments", by: (k) => k.spend_count, num: true, wide: true, cell: (k) => (!whole ? "Not read" : k.spend_count ? n(k.spend_count) : "None") }, { head: "Largest payment", by: (k) => k.max_spend_raw ? varaNumber(k.max_spend_raw) : -1, num: true, wide: true, cell: (k) => (k.max_spend_raw ? <Sum value={k.max_spend_raw}>{n(varaNumber(k.max_spend_raw))}</Sum> : NOT) },
  { head: "Voting lasts", tip: "The length of the decision period, at about three seconds per block.", by: (k) => k.decision_period ?? -1, num: true, cell: (k) => (k.decision_period == null ? NOT : <span data-tip={plural(k.decision_period, "block")}>{span(k.decision_period * 3000)}</span>) }, { head: "Marks held for", tip: "How long both approval and support must stay high enough for a vote to pass.", by: (k) => k.confirm_period ?? -1, num: true, wide: true, cell: (k) => (k.confirm_period == null ? NOT : <span data-tip={plural(k.confirm_period, "block")}>{span(k.confirm_period * 3000)}</span>) },
]} />

/** What was approved or paid, to whom, and what the chain shows since. */
function Payments({ list }: { list: TreasurySpendItem[] }) {
  const paid = list.filter((s) => s.status === "paid"), sum = paid.some((s) => s.amount_raw === null) ? null : paid.reduce((a, s) => a + Number(s.amount_raw), 0), most = Math.max(...list.map((s) => Number(s.amount_raw)))
  const since = (s: TreasurySpendItem) => { const o = s.post_payout_observed; return s.status !== "paid" ? <span className="text-soft">Nothing paid</span> : !o ? <span className="text-soft">Not read</span> : o.program_events + o.messages_to_declared_programs ? [o.program_events && plural(o.program_events, "new program"), o.messages_to_declared_programs && plural(o.messages_to_declared_programs, "message")].filter(Boolean).join(", ") : "Nothing seen" }
  return (
    <Panel title="Payments and what came of them" id="spends">
      <span id="outflow" />
      <Table label="Payments of the treasury" rows={list} rowKey={(s) => s.id} sort="Amount" top={10} cols={[
        { head: "Payment", by: (s) => s.index, width: "32%", cell: (s) => <span><Link to={`/grants/${s.id}`}>{s.title ?? nameOf(s)}</Link><small className="block text-[14px] text-soft">{s.beneficiary ? <>for <A to={`/address/${hexOf(s.beneficiary)}`}>{nameOfAccount(s.beneficiary)}</A></> : "for whom was not recorded"}</small></span> },
        { head: "Amount", width: "28%", wide: true, by: (s) => varaNumber(s.amount_raw), cell: (s) => s.amount_raw === null ? NOT : <Meter value={Number(s.amount_raw)} most={most} width={116}><Sum value={s.amount_raw}>{n(varaNumber(s.amount_raw))}</Sum></Meter> },
        { head: "State", by: (s) => s.payout_block ?? -1, width: "17%", cell: (s) => { const ts = timeOf(s.payout_block); return <><span data-tip={STATES[PAID[s.status]]}>{PAID[s.status]}</span>{s.status === "paid" && ts !== null && <span data-tip={dateTip(ts)}> about {day(ts)}</span>}</> } },
        { head: "Seen on Vara since", tip: "Program events and messages to the named programs observed after payment.", num: true, wide: true, cell: since },
      ]} open={(s) => <Facts rows={[["For", <Who id={s.beneficiary} />], ["Kind", kindOfVote({ name: s.track_name, track_id: s.track_id })], s.status === "paid" && sum !== null && sum > 0 && ["Share of all that was paid", pct(Number(s.amount_raw) / sum * 100)], s.payout_block != null && ["Paid in block", <Block b={s.payout_block} />], ["Programs they said they would build", s.declared_programs.length ? <span className="grid gap-1">{s.declared_programs.map((p) => <Link key={p} to={`/programs/${p}`}><Party id={p} asProgram /></Link>)}</span> : "None named"]]} />} />
    </Panel>
  )
}

/** A vote that the older record knows as open, while the live one could not be read, may have ended since. */
const stateOf = (v: Vote): End | "open" => v.end ?? (v.stage ? "open" : "unknown")
const has = (v: Vote, q: string) => [`vote ${v.index}`, `#${v.index}`, v.title, v.what, v.about, kindOfVote({ name: v.track }), v.track, v.by, v.to, ...(v.x?.calls ?? [])].some((x) => x?.toLowerCase().includes(q))
function Every({ votes, whole, spends, read, params, put }: { votes: Vote[]; whole: number; spends: TreasurySpendItem[]; read: boolean; params: URLSearchParams; put: (patch: Record<string, string>) => void }) {
  const q = params.get("find") ?? "", result = params.get("result") ?? "", about = params.get("about") ?? "", kinds = [...new Set(votes.map((v) => v.about))].sort(), text = q.trim().toLowerCase()
  const rows = votes.filter((v) => (!text || has(v, text)) && (!result || stateOf(v) === result) && (!about || v.about === about)), ends = [...new Set(votes.map(stateOf))]
  return (
    <Panel title={whole > votes.length ? `The newest ${n(votes.length)} of ${n(whole)} votes` : `All ${n(votes.length)} votes`} id="votes">
      {!read && <div className="mb-5"><Unavailable what={`How the votes stand now. The table shows them as they were counted on ${fmtDay(D.capture.boundary)}, ${fmtTime(D.capture.boundary)} UTC.`} /></div>}
      <div className="lk-filters" role="search" aria-label="Narrow the votes">
        <Find label="Find" hint="number, word, address" value={q} onChange={(find) => put({ find })} />
        <div className="lk-pick" data-set={!!result || undefined}><label htmlFor="tr-r">Result</label><select id="tr-r" value={result} onChange={(e) => put({ result: e.target.value })}><option value="">Any</option>{ends.map((x) => <option key={x} value={x}>{x === "open" ? "Open" : END[x]}</option>)}</select></div>
        <div className="lk-pick" data-set={!!about || undefined}><label htmlFor="tr-k">About</label><select id="tr-k" value={about} onChange={(e) => put({ about: e.target.value })}><option value="">Anything</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></div>
        {(q || result || about) && <Button size="small" kind="quiet" onClick={() => put({ find: "", result: "", about: "" })}>Clear all</Button>}
      </div>
      {!rows.length ? <Zero>votes match</Zero> : <Table label="Votes" rows={rows} rowKey={(v) => String(v.index)} sort="Vote" top={12} cols={[
        { head: "Vote", width: "46%", by: (v) => v.index, cell: (v) => <Named v={v} /> },
        { head: "Result", wide: true, by: (v) => v.ended ?? v.until ?? Infinity, cell: (v) => { const s = stateOf(v); return <span>{s === "open" ? <span data-tip={STATES.Voting}>Open</span> : s === "unknown" && !v.end ? <span data-tip="The current result could not be read.">{END[s]}</span> : <Result end={s} />}<small data-tip={s === "open" ? dateTip(v.until) : dateTip(v.ended, v.x?.ended_ts == null)} className="block text-[14px] text-soft">{s === "unknown" && !v.end ? "still open at the last count" : s !== "open" ? v.ended ? day(v.ended) : "date not recorded" : v.until ? `until about ${day(v.until)}` : "no date yet"}</small></span> } },
        { head: "In favour", tip: "The share of votes for the proposal among votes for and against, counting locks.", num: true, wide: true, width: "13%", by: (v) => (v.voted ? v.yes ?? 0 : -1), cell: (v) => (stateOf(v) === "unknown" ? <span className="text-soft">Not read</span> : v.voted === false ? <span className="text-soft">{v.behind ? "None" : "No votes"}</span> : v.yes === null ? <span className="text-soft">Not read</span> : pct(v.yes)) },
        { head: "Behind it", tip: "The share of all VARA that can vote used to vote yes or abstain, without extra weight for locks.", num: true, wide: true, width: "13%", by: (v) => v.behind ?? 0, cell: (v) => (v.behind === null ? <span className="text-soft">Not read</span> : pct(v.behind)) },
      ]} open={(v) => { const s = spends.find((x) => x.referendum_index === v.index); return <Facts rows={[["Asked by", <Who id={v.by} />], ["Asked on", v.asked === null ? NOT : <span data-tip={dateTip(v.asked, !v.x)}>{day(v.asked)}</span>], v.what !== null && !!v.title && ["It asked to", <span data-tip={v.raw ? sumTip(v.raw) : undefined}>{headline(v.what)}</span>], ["Kind of vote", kindOfVote({ name: v.track })], !!s && ["Its payment", <Link className="lk-link" to={`/grants/${s.id}`}>{s.amount_raw === null ? NOT : <Sum value={s.amount_raw}>{n(varaNumber(s.amount_raw))}</Sum>}</Link>]]} /> }} />}
    </Panel>
  )
}

const WHOSE = "The treasury belongs to VARA holders, who vote on payments."
function Fund({ t, fallback, live, has }: { t: TreasuryPayload; fallback: boolean; live: ReturnType<typeof useVotes>; has: ReturnType<typeof useHeld> }) {
  const { open, votes, page, whole, complete } = live, [params, setParams] = useSearchParams(), held = has.raw === null ? null : varaNumber(has.raw), asks = open.filter((v) => v.raw).sort((a, b) => varaNumber(b.raw) - varaNumber(a.raw))
  const waits = t.spends.filter((s) => s.status === "approved"), paid = t.spends.filter((s) => s.status === "paid"), done = t.spends.filter((s) => s.status !== "deciding" && !(s.kind === "referendum_spend" && s.payout_block === null && s.status !== "approved")), next = open.filter((v) => v.until && decides(v)).sort((a, b) => a.until! - b.until!)[0]
  const total = (list: TreasurySpendItem[]) => list.some((s) => s.amount_raw === null) ? null : list.reduce((a, s) => a + BigInt(s.amount_raw!), 0n)
  const pending = waits.length ? total(waits) : t.queued_approvals_raw, sent = total(paid), balance = has.balance ?? has.raw
  const put = (patch: Record<string, string>) => setParams((p) => { const q = new URLSearchParams(p); for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k); return q }, { replace: true, preventScrollReset: true })
  const pays: Ask[] = [...(waits.length && pending !== null ? [{ key: "approved", name: "Approved, not paid yet", called: "what is approved and not paid yet", raw: BigInt(pending) }] : []), ...asks.map((v) => ({ key: String(v.index), name: <Link to={`/referenda/${v.index}`}>Vote {v.index}{v.title ? `: ${v.title}` : ""}</Link>, called: `vote ${v.index}`, raw: BigInt(v.raw!) }))]
  return <>
    <PageHead title={<span data-tip={[balance !== null && `Treasury: ${sumTip(balance)}`, asks.length > 0 && `Requested: ${sumTip(asks.reduce((a, v) => a + BigInt(v.raw!), 0n))}`].filter(Boolean).join("\n") || undefined}>{headline(fundHead({ held: has.all ?? held, whole: has.all !== null, asks: page ? asks.map((v) => varaNumber(v.raw)) : null }))}</span>} />
    <div className="lk-grid tr">
      {fallback && <Unavailable what="The record of payments did not answer. Who was paid and how much is left out below." />}
      <Panel title="What is there and what is asked" about={WHOSE} id="balance">
        {held === null && <Unavailable what="What the treasury holds" why={t.account_read === "absent" ? "The chain has no such account." : "The chain did not answer."} />}
        {pays.length > 0 && (held === null ? <Scale label="Amounts of VARA on one scale" rows={pays} /> : <WhatIf held={BigInt(has.raw!)} now={has.now} whole={has.all !== null} pool={has.pool} asks={pays} />)}
        <div className={`lk-figures${pays.length ? " mt-7" : ""}`}>
          <Figure name="Votes open now" to="#floor" note={asks.length ? `${n(asks.length)} for VARA` : undefined}>{page ? n(open.length) : "Not read"}</Figure>
          {(!page || open.length > 0) && <Figure name="First vote closes" to={next ? `/referenda/${next.index}` : "#floor"} note={next ? <span data-tip={dateTip(next.until)}>Vote {next.index}, about {day(next.until)}</span> : undefined}>{!page ? "Not read" : next ? <span data-tip={dateTip(next.until)}>{next.left ? `in about ${next.left}` : "now"}</span> : "No date yet"}</Figure>}
          <Figure name="VARA approved, not paid" to={waits.length ? "#spends" : undefined} about={waits.length ? undefined : <>This is the total awaiting payment after approval.{!!t.queued_approvals_count && pending !== null && <><br />{sumTip(pending)}</>}</>} note={waits.length || t.queued_approvals_count ? plural(waits.length || t.queued_approvals_count, "payment") : undefined}>{waits.length || t.queued_approvals_count ? pending === null ? "Amount not read" : <Sum value={pending}>{n(Number(pending) / 1e12)}</Sum> : t.queued_approvals_count === null ? "Not read" : "None"}</Figure>
          <Figure name="VARA paid out" to={done.length ? "#spends" : undefined} about={done.length ? undefined : "Only completed payments count."} note={paid.length ? plural(paid.length, "payment") : fallback ? undefined : complete ? undefined : `Newest ${n(t.referenda.length)} votes only`}>{fallback ? "Not read" : paid.length ? sent === null ? "Amount not read" : <Sum value={sent}>{n(Number(sent) / 1e12)}</Sum> : "None"}</Figure>
        </div>
      </Panel>
      <Open votes={open} read={!!page} />
      {!!page && <About votes={votes} pick={(k) => { put({ about: k }); document.getElementById("votes")?.scrollIntoView({ block: "start" }) }} />}
      {done.length > 0 && <Payments list={done} />}
      <Every votes={votes} whole={whole} spends={t.spends} read={!!page} params={params} put={put} />
    </div>
    <Read of={live} />
    <div id="check"><Exact limits={t.limitations}><Facts rows={[
      ["The treasury’s own address", t.account ? <span className="flex flex-wrap items-center gap-2"><A to={varaExplorer.account(t.account)}>{t.account}</A><Copy text={t.account} /></span> : NOT],
      ["Payments counted at block", <Block b={t.finalized_block} />],
      ["Approved payments in the queue", t.queued_approvals_count === null ? "Not read" : n(t.queued_approvals_count)],
      ["Picture for sharing", <A to={`${location.origin}/v1/explorer/cards/treasury.png?capture=${CAPTURE_ID}`}>The treasury today</A>],
      ["Source files", <A to={location.origin + explorerUrl("/download/inputs.tar.gz")}>What was read, and the script that reads it</A>],
      ["Something missing or wrong", <A to="/api#corrections">Name a program or report a mistake</A>],
    ]} />{t.tracks.length > 0 && <div className="mt-6"><Kinds tracks={t.tracks} votes={votes} whole={!fallback} /></div>}</Exact></div>
  </>
}

export function TreasuryPage() {
  const { data, loading, error, fallback } = useTreasury(), live = useVotes(data?.referenda), has = useHeld(data?.account_read === "ok" ? data.free_raw : null)
  return (
    <Shell>
      <PageMeta title="Treasury" description="What Vara’s treasury holds, what is asked of it, how the votes stand, and what was paid." canonical="/treasury" image={`${location.origin}/v1/explorer/cards/treasury.png?capture=${CAPTURE_ID}`} />
      {data && !live.loading ? <Fund t={data} fallback={fallback} live={live} has={has} /> : loading || live.loading ? <><PageHead title={<Skeleton w="min(100%, 24em)" h={75} />} /><div className="lk-grid"><Panel title="What is there and what is asked" about={WHOSE}><Skeleton h={332} className="max-md:min-h-[516px]" /></Panel><Panel title="Votes open now" span={8}><Skeleton h={300} /></Panel><Panel title="What the votes are about" span={4}><Skeleton h={300} /></Panel></div></>
        : <><PageHead title="The treasury could not be read just now." /><Unavailable what="The treasury" why={error} /></>}
    </Shell>
  )
}
