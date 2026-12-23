import type { ReactNode } from "react"
import { Link, useParams } from "react-router"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { A, Button, Facts, Figure, Fold, Meter, PageHead, Panel, Skeleton, Unavailable } from "@/look"
import { headline } from "@/components/vara"
import { STATES } from "@/lib/plain"
import { span } from "@/components/waiting/words"
import { CAPTURE_ID, away } from "@/lib/api"
import { D, handleOf, n, plural, sumTip, varaNumber } from "@/lib/data"
import { useReferendum, type ReferendumPayload, type TreasuryTrackSummary } from "@/lib/treasury"
import { subsquare, varaExplorer } from "@/lib/vara"
import { Block, Exact, NOT, Needs, Read, Steps, Who, ahead, dateTip, decides, dollars, hexOf, kindOfVote, timeOf, useHeld, useVotes, type Vote } from "./treasury/parts"
import { END, STAGE, against, voteHead, type End } from "./treasury/say"
import { WhoVoted } from "./treasury/Voters"

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const WAITS = {
  deposit: "Someone must pay the deposit before the vote can be decided.",
  preparing: "Votes count towards a decision once the decision period begins.",
  queued: "Another vote of this kind must end before the decision period begins.",
}

/** How the votes stand, or stood in the last block before the end, against the two things a vote needs. */
function Stands({ v }: { v: Vote }) {
  const { r, x } = v, tally = x ? [x.ayes, x.nays] : [r?.tally?.ayes_raw, r?.tally?.nays_raw], confirm = (D.chain?.governance.tracks as TreasuryTrackSummary[] | undefined)?.find((t) => t.name === v.track)?.confirm_period
  return (
    <Panel title={v.end ? "How it stood at the end" : "How it stands"} span={v.end ? 4 : 7} about={v.stage && (decides(v) ? `Both shares must reach their targets${confirm ? ` and stay there for ${span(confirm * 3000)}` : ""} for the vote to pass.` : WAITS[v.stage as keyof typeof WAITS])} aside={v.passes === null ? undefined : v.passes ? <b>Would pass so far</b> : <b>Would not pass so far</b>}>
      <>
        <Needs v={v} />
        {v.voted && tally[0] != null && tally[1] != null && <div className="lk-figures mt-5">
          <Figure name="Votes for" about={<>Votes in favour count more when VARA stays locked for longer.<br />{sumTip(tally[0], "votes")}</>}>{n(varaNumber(tally[0]))}</Figure>
          <Figure name="Votes against" about={<>Votes against count more when VARA stays locked for longer.<br />{sumTip(tally[1], "votes")}</>}>{n(varaNumber(tally[1]))}</Figure>
        </div>}
      </>
    </Panel>
  )
}

function When({ v }: { v: Vote }) {
  const { r, x } = v, o = x?.open ?? null, began = o ? o.deciding_ts : timeOf(r?.deciding_since), whole = decides(v) && began && v.until ? v.until - began : null, gone = whole ? Math.min(whole, Math.max(0, v.now - began!)) : null, D1 = 86_400_000, enough = o?.enough_ts ?? null
  return (
    <Panel title={v.end || !decides(v) ? "When" : "When it closes"} span={v.end ? 4 : 5}>
      {gone !== null && <div className="tr-need mb-4"><p><b data-tip={dateTip(v.until)}>{v.left ? `About ${v.left} left` : "Closing now"}</b><span className="text-soft">of {plural(Math.round(whole! / D1), "day")}</span></p><Meter value={gone} of={whole!} tip={`${Math.round(gone / whole! * 100)}% of the time is over`} color="var(--soft)" /></div>}
      <Steps rows={[
        { name: "Asked", ts: v.asked, estimated: !x, block: x?.submitted_block ?? r?.submitted_block },
        began !== null && { name: "The decision period began", ts: began, estimated: !o },
        v.stage === "confirming" && { name: "Has enough votes, must keep them", ts: enough, when: "now" },
        v.stage === "deciding" && v.passes && { name: "Has enough votes, if they stay as they are", ts: enough, when: "ahead" },
        ahead(v),
        v.end && { name: END[v.end], ts: v.ended, estimated: x?.ended_ts == null, block: x?.ended_block ?? r?.decided_block, when: "now" },
      ]} />
    </Panel>
  )
}

/** What the vote changes, as far as its call was read. */
function Would({ v, has, spend }: { v: Vote; has: ReturnType<typeof useHeld>; spend: ReferendumPayload["spend"] }) {
  const ask = varaNumber(v.raw), ready = varaNumber(has.raw), held = has.all ?? ready, done = v.end && v.end !== "passed", said: ReactNode[] = [
    v.title && <b>{v.title}</b>,
    v.raw ? <>{done ? "It asked for" : v.end ? "It approved" : "The treasury pays"} <span data-tip={sumTip(v.raw)}><b>{headline(`${n(ask)} VARA`)}</b>{dollars(ask) && `, ${dollars(ask)}`}</span>{v.to && <>{dollars(ask) && ","} {done || v.end ? "for" : "to"} <Who id={v.to} /></>}.</> : v.x && !v.what && (v.x.calls ? "What it asked is no longer on the chain." : "What it asked could not be decoded."),
    v.what && (!v.raw || (v.x?.calls?.length ?? 0) > 1) && `${v.end ? `It asked to ${v.what}` : cap(v.what)}.`,
    v.raw && !v.end && has.raw !== null && held > 0 && <span data-tip={sumTip(has.balance ?? has.raw)}>{headline(`The treasury ${has.now ? `holds ${n(held)} VARA now` : `had ${n(held)} VARA ready to pay at the count of the day`}. The request is ${against(ask, held)}.${has.now && ask > held ? " If the vote passes, it can only be paid once the treasury holds the whole amount." : has.pool && ask > ready ? ` Only ${n(ready)} VARA of it is ready to pay. The rest is staked and takes 7 days to take out.` : ""}`)}</span>,
    spend && <Link className="lk-link" to={`/grants/${spend.id}`}>{spend.status === "paid" ? "What was paid and what came of it" : "The payment it is about"}</Link>,
    <>The reasons its author gave are on <A to={subsquare.referendum(v.index)}>Subsquare</A>.</>,
  ]
  return <Panel title={v.end ? "What it was about" : "If it passes"} span={v.end ? 4 : 7} aside={v.about === "Not read" || v.about === "Not on the chain" ? undefined : v.about}><ul className="tr-words">{said.filter(Boolean).map((x, i) => <li key={i}>{headline(x)}</li>)}</ul></Panel>
}

function Asker({ v, votes, complete }: { v: Vote; votes: Vote[]; complete: boolean }) {
  const id = v.by && hexOf(v.by), others = id ? votes.filter((x) => x.index !== v.index && x.by && hexOf(x.by) === id) : [], ends = [...new Set(others.map((x) => x.end))], word = (e: End | null) => (e ? END[e] : "Open")
  return (
    <Panel title="Who asked" span={v.end ? undefined : 5}>
      <div><Who id={v.by} /></div>
      <p className="mt-4">{!others.length ? <span className="text-soft">{complete ? "This wallet has asked for no other vote." : votes.length < 2 ? "Whether this wallet asked for other votes could not be read." : `None of the other ${n(votes.length - 1)} votes read so far came from this wallet.`}</span> : <>It asked for {!complete && "at least "}<b>{plural(others.length, "other vote")}</b>: {ends.map((e) => `${n(others.filter((x) => x.end === e).length)} ${word(e).toLowerCase()}`).join(", ")}.</>}</p>
      {others.length > 0 && <Fold summary="Show them"><Facts rows={ends.map((e) => [word(e), <span className="flex flex-wrap gap-x-4 gap-y-1">{others.filter((x) => x.end === e).map((x) => <Link key={x.index} className="lk-link" to={`/referenda/${x.index}`}>Vote {x.index}: {x.title ?? (x.raw ? <span data-tip={sumTip(x.raw)}>{headline(`pay ${n(varaNumber(x.raw))} VARA`)}</span> : x.about.toLowerCase())}</Link>)}</span>])} /></Fold>}
    </Panel>
  )
}

function One({ v, live, data, fallback }: { v: Vote; live: ReturnType<typeof useVotes>; data: ReferendumPayload | null; fallback: boolean }) {
  const { r } = v, open = v.x?.open, has = useHeld(data?.treasury_free_raw), card = `${location.origin}/v1/explorer/cards/referendum/${v.index}.png?capture=${CAPTURE_ID}`, title = voteHead(v), recipient = v.to && handleOf(v.to)
  return <>
    <PageMeta title={`Vote ${v.index}`} description={title} canonical={`/referenda/${v.index}`} image={r ? card : undefined} />
    <Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], `Vote ${v.index}`]} />
    <PageHead title={<span data-tip={[v.raw && sumTip(v.raw), v.end ? dateTip(v.ended, v.x?.ended_ts == null) : v.left && dateTip(v.until)].filter(Boolean).join("\n") || undefined}>{recipient && title.includes(recipient) ? <>{headline(title.split(recipient)[0])}<A to={`/address/${v.to}`}>{recipient}</A>{headline(title.split(recipient)[1])}</> : headline(title)}</span>} sub={<>Anyone holding VARA {v.end ? "could" : "can"} vote.</>} aside={<Button kind="lead" to={subsquare.referendum(v.index)}>{v.end ? "Read it on Subsquare" : "Read it and vote on Subsquare"}</Button>} />
    <div className="lk-grid">
      {fallback && <Unavailable what="The full record of this vote did not answer. Its amount and its count may be missing below." />}
      {v.end && <Would v={v} has={has} spend={data?.spend ?? null} />}
      {v.end ? (v.behind ?? v.yes) !== null && <Stands v={v} /> : v.stage ? <Stands v={v} /> : <Unavailable what="How the vote stands now" />}
      {(v.end || v.stage) && <When v={v} />}
      <WhoVoted key={v.index} index={v.index} ended={!!v.end} nobody={v.voted === false} />
      {!v.end && <Would v={v} has={has} spend={data?.spend ?? null} />}
      <Asker v={v} votes={live.votes} complete={live.complete} />
    </div>
    {!v.end && <Read of={live} />}
    <Exact limits={data?.limitations ?? []}><Facts rows={[
      ["Kind of vote", kindOfVote({ name: v.track })], ["Its name on the chain", <>{v.track?.replaceAll("_", " ") ?? NOT}{r?.track_id != null && `, track ${r.track_id}`}</>],
      !!v.title && ["Title from", r?.title_source === "subsquare" || !r?.title_source ? "Subsquare" : r.title_source],
      !!v.x?.calls?.length && ["What it would run", v.x.calls.join(", ")],
      ["State", v.end ? <span data-tip={STATES[END[v.end]]}>{END[v.end]}</span> : v.stage ? <span data-tip={STATES[STAGE[v.stage]]}>{STAGE[v.stage]}</span> : NOT],
      v.yes !== null && v.voted !== false && ["Approval", `${+v.yes.toFixed(4)}%`], v.behind !== null && ["Support", `${+v.behind.toFixed(4)}%`],
      r?.treasury_share_pct != null && ["Asked, of what the treasury had ready to pay", `${n(r.treasury_share_pct)}%`],
      (v.x ?? r)?.submitted_block != null && ["Asked in block", <Block ts={v.x?.submitted_ts} b={(v.x ?? r)!.submitted_block} />], (open?.deciding_block ?? r?.deciding_since) != null && ["The decision period began in block", <Block ts={open?.deciding_ts} b={open?.deciding_block ?? r?.deciding_since} />],
      open?.until_block != null && [v.stage === "deposit" ? "Dropped, unless its deposit is paid by block" : `${ahead(v)?.name ?? "Stage ends"} at block`, <A data-tip={dateTip(open.until_ts)} to={`/chain?block=${open.until_block}`}>{n(open.until_block)}</A>], open?.enough_block != null && [v.stage === "confirming" ? "Has had enough votes since block" : "Would have enough votes from block", <A data-tip={dateTip(open.enough_ts, v.stage !== "confirming")} to={`/chain?block=${open.enough_block}`}>{n(open.enough_block)}</A>],
      (v.x?.ended_block ?? r?.decided_block) != null && ["Ended in block", <Block ts={v.x?.ended_ts} b={v.x?.ended_block ?? r?.decided_block} />], r?.decision_period != null && ["Decision period", `${n(r.decision_period)} blocks`],
      v.x?.ended_block ? ["Votes counted in block", <Block b={v.x.ended_block - 1} />] : open && live.page ? ["Votes counted in block", <Block b={live.page.block} />] : data && ["Record read at block", <Block b={data.finalized_block} />], ["On the chain", <A to={varaExplorer.referendum(v.index)}>Vara Explorer</A>], r && ["Picture for sharing", <A to={card}>Vote {v.index}, as it stood</A>],
    ]} /></Exact>
  </>
}

export function ReferendumPage() {
  const { index: raw = "" } = useParams(), index = /^\d+$/.test(raw) ? Number(raw) : NaN
  const { data, loading, error, fallback } = useReferendum(index), live = useVotes(data ? [data.referendum] : undefined), { votes, whole } = live, v = votes.find((x) => x.index === index)
  return (
    <Shell>
      {v && !(loading && !data) && !live.loading ? <One v={v} live={live} data={data ?? null} fallback={fallback && !v.x} /> : <>
        <PageMeta title={`Vote ${raw}`} noindex /><Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], `Vote ${raw}`]} />
        {loading || live.loading ? <><PageHead title={<Skeleton w="min(100%, 24em)" h={36} />} /><div className="lk-grid"><Panel title="How it stands" span={7}><Skeleton h={250} /></Panel><Panel title="When it closes" span={5}><Skeleton h={250} /></Panel><Panel title="Who voted"><Skeleton h={250} /></Panel></div></>
          : <><PageHead title={away(error) ? `Vote ${raw} could not be read just now.` : index < whole ? `Vote ${raw} has not been read yet.` : `Vote ${raw} is not in the record.`} sub={<>{!!whole && `Votes are numbered from 0 to ${n(whole - 1)} so far. `}{index >= 0 && <>Look for it on <A to={subsquare.referendum(index)}>Subsquare</A>.</>}</>} aside={<Button to="/treasury#votes">All votes</Button>} />{away(error) && <Unavailable what="The record of votes" why={error} />}</>}
      </>}
    </Shell>
  )
}
