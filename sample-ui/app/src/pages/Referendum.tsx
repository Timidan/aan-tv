import { useState } from "react"
import { Link, useParams } from "react-router"
import { Bank, ClockCounterClockwise, Scales, Timer, UsersThree } from "@phosphor-icons/react"
import { Crumb, Ext, PageMeta, Section, Shell, Unavailable } from "@/Shell"
import { BlockAxis, Figures, HATCH, Meter, Panel, type AxisPoint } from "@/components/analytics"
import { ListSkeleton } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { CompositionBar } from "@/components/viz"
import { stateWord } from "@/components/chain-strip"
import { CAPTURE_ID } from "@/lib/api"
import { fmtDay, n, vara, varaNumber } from "@/lib/data"
import { subsquare, varaExplorer } from "@/lib/vara"
import { useReferendum } from "@/lib/treasury"
import { Limits, STATUS_WORD, Who, pctText } from "@/pages/Treasury"

/** Ayes from the left, nays from the right, on one bar as wide as all votes cast. The two colours name the sides;
 *  neither is the colour of a result. */
function Balance({ ayes, nays }: { ayes: string | null | undefined; nays: string | null | undefined }) {
  const a = ayes == null ? null : varaNumber(ayes), b = nays == null ? null : varaNumber(nays)
  const known = a != null && b != null, total = (a ?? 0) + (b ?? 0)
  const side = (word: string, raw: string | null | undefined, cls = "") => <div className={cls}><div className="label">{word}</div><div className="num font-mono text-[18px] text-bone">{raw == null ? <span className="text-[13px] text-unknown">unavailable</span> : <>{vara(raw)}<span className="ml-1 text-[12px] text-bone-2">VARA</span></>}</div></div>
  return (
    <div>
      <div className="flex items-end justify-between gap-4">{side("Ayes", ayes)}{side("Nays", nays, "text-right")}</div>
      <div className="mt-2 flex h-3 w-full gap-[2px]" style={{ background: known && total > 0 ? undefined : known ? "var(--grid)" : HATCH }} role="img" aria-label={known ? `Ayes ${vara(ayes)} VARA, nays ${vara(nays)} VARA` : "The tally is unavailable"}>
        {known && total > 0 && <><div className="h-full" style={{ flex: `${a} 1 0`, minWidth: a > 0 ? 2 : 0, background: "var(--series-1)" }} /><div className="h-full" style={{ flex: `${b} 1 0`, minWidth: b > 0 ? 2 : 0, background: "var(--series-2)" }} /></>}
      </div>
      {known && total === 0 && <div className="mt-1 font-mono text-[12px] text-bone-2">no vote recorded</div>}
    </div>
  )
}

/* One referendum, in the order a voter reads it: what is asked and by whom, how the vote stands and when it closes,
   what share of the treasury it is, and what the same requester asked for before. No verdict on the proposal. */

export function ReferendumPage() {
  const { index: raw = "" } = useParams()
  const index = /^\d+$/.test(raw) ? Number(raw) : NaN
  const { data, loading, error, fallback } = useReferendum(index)
  const crumb = <Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], `Referendum ${raw}`]} />
  if (loading) return <Shell wide={false}>{crumb}<div className="mt-6"><ListSkeleton rows={6} /></div></Shell>
  if (!data) return <Shell wide={false}><PageMeta title={`Referendum ${raw}`} noindex />{crumb}<div className="mt-6"><Unavailable what={`Referendum ${raw}`} why={error ?? "this capture holds no referendum with that number"} /></div></Shell>

  const r = data.referendum
  const deciding = r.state === "ongoing" || r.state === "deciding"
  const card = `/v1/explorer/cards/referendum/${r.index}.png?capture=${CAPTURE_ID}`
  const free = data.treasury_free_raw
  const h = r.requester_history
  // the referendum's own blocks, with the block this capture was read at placed among them
  const clock = ([
    r.submitted_block != null && { key: "submitted", at: r.submitted_block, label: "Submitted", tone: "muted" as const },
    r.deciding_since != null && { key: "deciding", at: r.deciding_since, label: "Deciding since" },
    { key: "read", at: data.finalized_block, label: "This capture was read", tone: "proof" as const },
    deciding && r.deadline_block != null && { key: "closes", at: r.deadline_block, label: "Closes", detail: r.deadline_estimate ? `about ${fmtDay(r.deadline_estimate.slice(0, 10), true)}` : undefined, tone: "signal" as const },
    !deciding && r.decided_block != null && { key: "decided", at: r.decided_block, label: `Decided: ${stateWord(r.state)}` },
  ] as (AxisPoint | false | null)[]).filter((p): p is AxisPoint => !!p).sort((a, b) => a.at - b.at)
  const elapsed = deciding && r.deciding_since != null && r.decision_period ? Math.max(0, Math.min(100, ((data.finalized_block - r.deciding_since) / r.decision_period) * 100)) : null
  return (
    <Shell wide={false}>
      <PageMeta title={`Referendum ${r.index}`} description={r.title ?? `Vara OpenGov referendum ${r.index}`} canonical={`/referenda/${r.index}`} image={`${location.origin}${card}`} />
      {crumb}
      <header className="mt-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-x-3 font-mono text-[12px] text-bone-2">
          <span className="text-bone">{stateWord(r.state)}</span>
          <span>{r.track_name ?? (r.track_id != null ? `track ${r.track_id}` : "track not recorded")}</span>
          <span>read at block {n(data.finalized_block)}</span>
        </div>
        <h1 className="mt-2 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">Referendum {r.index}</h1>
        <p className="mt-3 max-w-[72ch] text-[17px] leading-relaxed text-bone">{r.title ?? "No title recorded."}{r.title_source && <span className="ml-1 font-mono text-[11px] text-bone-3">· title from Subsquare, not the chain</span>}</p>
        <p className="mt-2 flex flex-wrap gap-x-4 font-mono text-[12px]"><Ext className="hover:underline" href={varaExplorer.referendum(r.index)}>Vara explorer</Ext><Ext className="text-bone-2 hover:underline" href={subsquare.referendum(r.index)}>Subsquare</Ext>{data.spend && <Link className="text-bone-2 hover:underline" to={`/grants/${data.spend.id}`}>Spend record · {STATUS_WORD[data.spend.status]}</Link>}</p>
        {fallback && <div className="mt-3"><Unavailable what="The referendum route" why="it did not answer; this page comes from the capture's chain summary, which holds no amount, deadline, requester history or votes" /></div>}
      </header>

      <Figures className="mt-4" cells={[
        { label: "Amount asked", value: r.amount_raw == null ? null : vara(r.amount_raw), unit: "VARA", why: "no amount is recorded", sub: r.treasury_share_pct != null ? `${pctText(r.treasury_share_pct)} of the treasury` : undefined },
        { label: "Beneficiary", value: r.beneficiary ? <span className="font-mono text-[15px]"><Who id={r.beneficiary} /></span> : null, why: "not recorded" },
        { label: "Proposer", value: r.proposer ? <span className="font-mono text-[15px]"><Who id={r.proposer} /></span> : null, why: "not recorded" },
        { label: deciding ? "Closes" : "Decided at block", value: deciding ? (r.deadline_estimate ? fmtDay(r.deadline_estimate.slice(0, 10)) : r.deadline_block != null ? n(r.deadline_block) : null) : r.decided_block != null ? n(r.decided_block) : null, why: "not recorded", sub: deciding && r.deadline_block != null ? `about, at block ${n(r.deadline_block)}` : undefined, tip: deciding ? "The date is an estimate from the closing block and assumes the chain keeps its current pace." : undefined },
      ]} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="The vote" icon={Scales} info="Approval is ayes against all votes cast; support is the turnout the track counts. Neither is drawn against a passing line: the page reports the tally and does not call the result.">
          <Balance ayes={r.tally?.ayes_raw} nays={r.tally?.nays_raw} />
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Meter label="Approval" pct={r.approval_pct} />
            <Meter label="Support" pct={r.support_pct} color="var(--series-3)" />
          </div>
        </Panel>

        <Panel title="The clock" icon={Timer} info="Block numbers from the chain's own record of the referendum, with the block this capture was read at. The inked stretch is the part of the decision period already behind that block.">
          {clock.length < 2 ? <Unavailable what="The decision timeline" why="fewer than two of its blocks are recorded in this capture" /> : <>
            {elapsed != null && <div className="mb-3 flex flex-wrap items-baseline gap-x-3"><span className="num font-display text-[28px] leading-none text-bone">{elapsed.toFixed(0)}%</span><span className="font-mono text-[12px] text-bone-2">of the decision period elapsed · {n(r.decision_period!)} blocks in all</span></div>}
            <BlockAxis label="Referendum blocks" points={clock} format={(b) => `block ${n(b)}`} fill={deciding && r.deciding_since != null ? { from: r.deciding_since, to: data.finalized_block } : undefined} />
          </>}
        </Panel>

        <Panel title="Share of the treasury" icon={Bank}>
          {r.amount_raw && free
            ? <CompositionBar parts={[{ key: "ask", label: "This ask", color: "var(--series-2)", value: varaNumber(r.amount_raw) }, { key: "rest", label: "Rest of the treasury", color: "var(--grid)", value: Math.max(0, varaNumber(free) - varaNumber(r.amount_raw)) }]} unit="VARA" height={14} legend="column" ariaLabel={`This ask is ${pctText(r.treasury_share_pct)} of the treasury's ${vara(free)} VARA`} />
            : <Unavailable what="Share of the treasury" why={r.amount_raw ? "the treasury balance was not read" : "no amount is recorded for this referendum"} />}
          {r.treasury_share_pct != null && <p className="mt-2 font-mono text-[12px] text-bone-2">{pctText(r.treasury_share_pct)} of {vara(free)} VARA held at block {n(data.finalized_block)}</p>}
        </Panel>

        <Panel title="Who voted" icon={UsersThree} info="How much of the aye vote came from the three largest voters. It describes the tally; it says nothing about the voters.">
          {r.voter_stats.source === "unavailable"
            ? <Unavailable what="Voter concentration" why="individual votes were not read from the chain for this capture" />
            : <>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3"><span className="num font-display text-[28px] leading-none text-bone">{r.voter_stats.distinct_voters == null ? "not recorded" : n(r.voter_stats.distinct_voters)}</span><span className="font-mono text-[12px] text-bone-2">distinct voters</span></div>
              <Meter label="Aye votes from the three largest voters" pct={r.voter_stats.top3_aye_share_pct} color="var(--series-4)" />
            </>}
        </Panel>
      </div>

      <div className="mt-4"><Panel title="What the requester asked before" icon={ClockCounterClockwise}>
        {fallback ? <Unavailable what="Requester history" why="it is not in the capture's chain summary" />
          : h.prior_referenda === 0 ? <QuietState glyph="rosette">No earlier referendum by this requester is recorded.</QuietState>
          : <>
            <Figures cells={[
              { label: "Earlier referenda", value: n(h.prior_referenda) },
              { label: "Approved", value: n(h.prior_approved) },
              { label: "Awarded in total", value: vara(h.prior_awarded_raw), unit: "VARA" },
            ]} />
            {h.items.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5">{h.items.map((x) => (
              <li key={x.referendum_index}><Tooltip><TooltipTrigger asChild>
                <Link to={`/referenda/${x.referendum_index}`} className="inline-flex min-h-7 items-center gap-1.5 rounded-[2px] border border-border px-2 font-mono text-[12px] text-bone-2 transition-colors hover:border-bone-3 hover:text-bone"><span className="num text-bone">#{x.referendum_index}</span>{stateWord(x.state)}{x.amount_raw && <span className="num">· {vara(x.amount_raw)} VARA</span>}</Link>
              </TooltipTrigger><TooltipContent side="top">{x.title ?? "untitled"}</TooltipContent></Tooltip></li>
            ))}</ul>}
          </>}
      </Panel></div>

      <Section title="Evidence card">
        <EvidenceCard src={card} alt={`Evidence card for referendum ${r.index}, capture ${CAPTURE_ID.slice(8, 20)}`} />
      </Section>
      <Limits items={data.limitations} />
    </Shell>
  )
}

/** The capture's PNG card: shown, copied as an image where the browser allows it, else its link. */
export function EvidenceCard({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<"idle" | "copied" | "link" | "failed">("idle")
  const [missing, setMissing] = useState(false)
  async function copy() {
    try {
      // the blob is handed over as a promise, so Safari still counts the click as the gesture
      await navigator.clipboard.write([new ClipboardItem({ "image/png": fetch(src).then((r) => r.blob()) })])
      setState("copied")
    } catch {
      try { await navigator.clipboard.writeText(`${location.origin}${src}`); setState("link") } catch { setState("failed") }
    }
  }
  if (missing) return <Unavailable what="Evidence card" why="the card for this capture was not returned" />
  return (
    <div>
      <img src={src} alt={alt} width={1200} height={630} loading="lazy" onError={() => setMissing(true)} className="h-auto w-full max-w-[600px] border border-border" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn" onClick={copy}>Copy evidence card</button>
        <a className="font-mono text-[12px] text-bone-2 underline" href={src} target="_blank" rel="noopener">Open the PNG</a>
        <span role="status" className="font-mono text-[12px] text-bone-2">{state === "copied" ? "Card copied as an image" : state === "link" ? "This browser cannot copy images; the link was copied" : state === "failed" ? "Copy failed; use Open the PNG" : ""}</span>
      </div>
    </div>
  )
}
