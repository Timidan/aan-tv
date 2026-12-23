import { useState } from "react"
import { Link, useParams } from "react-router"
import { Path, SealCheck, Selection } from "@phosphor-icons/react"
import { Crumb, Ext, KV, Note, PageMeta, Shell, Unavailable } from "@/Shell"
import { BlockAxis, Chips, Figures, Panel, type AxisPoint } from "@/components/analytics"
import { ListSkeleton } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { explorerUrl } from "@/lib/api"
import { n, programPath, stateWord, vara, words } from "@/lib/data"
import { subscan, subsquare, varaExplorer } from "@/lib/vara"
import { STATUS_WORD, useGrant, type TimelineEntry } from "@/lib/treasury"
import { Amount, Block, Day, Limits, Who } from "@/pages/Treasury"

/* One treasury payout as four bands: the payout as the chain records it, what the beneficiary declared they would
   build (kept apart, because a declaration is not an observation), what the chain shows before and after the payout,
   and how to check or correct all of it. */

/** A timeline row's own explorer link, by the shape of its reference. */
function refHref(e: TimelineEntry) {
  const ref = e.explorer_ref
  if (ref && /^\d+-\d+$/.test(ref)) { const [b, i] = ref.split("-"); return varaExplorer.extrinsic(b!, Number(i)) }
  if (ref && /^\d+$/.test(ref)) return varaExplorer.block(ref)
  if (ref && /^0x[0-9a-fA-F]{64}$/.test(ref)) return e.kind === "message" ? varaExplorer.message(ref) : varaExplorer.program(ref)
  return e.block != null ? varaExplorer.block(e.block) : null
}

type Group = "before" | "payout" | "after" | "declared"
const GROUP_WORD: Record<Group, string> = { before: "before the payout", payout: "the payout", after: "after the payout", declared: "declared by the beneficiary" }
const TONE = { before: "muted", payout: "signal", after: "bone", declared: "context" } as const
const FILTERS: { key: Group | "all"; label: string }[] = [{ key: "all", label: "All" }, { key: "before", label: "Before" }, { key: "after", label: "After" }, { key: "declared", label: "Declarations" }]

/** `split`: a payout is recorded, so "before" and "after" mean something. */
function Entry({ e, group, split, on, id, onPick }: { e: TimelineEntry; group: Group; split: boolean; on: boolean; id: string; onPick: () => void }) {
  const internal = e.explorer_ref?.startsWith("/") ? e.explorer_ref : null
  const href = internal ? null : refHref(e)
  return (
    <li id={id} data-on={on} onClick={(event) => { if (!(event.target as HTMLElement).closest("a")) onPick() }} className="cursor-pointer scroll-mt-24 bg-card px-3 py-2 transition-colors hover:bg-secondary data-[on=true]:bg-secondary data-[on=true]:shadow-[inset_0_0_0_1px_var(--aan-bone)]">
      <div className="num font-mono text-[11px] text-bone-2">{e.block != null ? `block ${n(e.block)}` : "block not recorded"}{e.ts && ` · ${e.ts.slice(0, 10)}`}{(split || group === "declared") && <> · <span className={group === "declared" ? "text-context" : ""}>{GROUP_WORD[group]}</span></>}</div>
      <div className="text-[14px] text-bone">{internal ? <Link className="hover:underline" to={internal}>{e.label}</Link> : href ? <Ext className="hover:underline" href={href}>{e.label}</Ext> : e.label}</div>
      {e.detail && <div className="font-mono text-[12px] text-bone-2">{e.detail}</div>}
      {e.block != null && <span className="inline-flex gap-3 font-mono text-[11px] text-bone-3"><Ext className="hover:underline" href={varaExplorer.block(e.block)}>Vara explorer</Ext><Ext className="hover:underline" href={subscan.block(e.block)}>Subscan</Ext></span>}
    </li>
  )
}

const band = "border-t border-border py-6"

export function GrantPage() {
  const { id = "" } = useParams()
  const { data, loading, error, fallback } = useGrant(id)
  const [show, setShow] = useState<Group | "all">("all")
  const [picked, setPicked] = useState<string | null>(null)
  const crumb = <Crumb items={[["AAN-TV", "/"], ["Treasury", "/treasury"], id]} />
  if (loading) return <Shell wide={false}>{crumb}<div className="mt-6"><ListSkeleton rows={6} /></div></Shell>
  if (!data) return <Shell wide={false}><PageMeta title={`Grant ${id}`} noindex />{crumb}<div className="mt-6"><Unavailable what={`Grant ${id}`} why={error ?? "this capture holds no spend with that id"} /></div></Shell>

  const g = data.grant
  const pay = g.payout_block
  // a declaration is the beneficiary's own and stays its own group; an undated row is not activity after the payout
  const events = data.timeline.map((e, i) => ({ e, key: String(i), group: (e.kind === "declaration" ? "declared" : pay != null && e.block === pay ? "payout" : pay != null && e.block != null && e.block > pay ? "after" : "before") as Group }))
  const shown = events.filter((x) => show === "all" || x.group === show)
  const axis: AxisPoint[] = events.filter((x) => x.e.block != null).map((x) => ({ key: x.key, at: x.e.block!, label: x.e.label, detail: x.e.detail || undefined, tone: TONE[x.group] }))
  // the payout is marked even when the timeline holds no row for it
  if (pay != null && !events.some((x) => x.group === "payout")) axis.push({ key: "payout", at: pay, label: "Payout", tone: "signal" })
  const pick = (key: string | null) => {
    setPicked(key)
    if (key && !shown.some((x) => x.key === key)) setShow("all")
    if (key) requestAnimationFrame(() => document.getElementById(`ev-${key}`)?.scrollIntoView({ block: "nearest" }))
  }
  const o = g.post_payout_observed
  const declared = g.declared_programs.length > 0 || g.declared_repo || g.declared_url
  return (
    <Shell wide={false}>
      <PageMeta title={g.title ?? `Grant ${g.id}`} description={`Treasury ${g.kind === "proposal" ? "proposal" : "spend"} ${g.id}: the payout, what was declared, and what the chain shows after it.`} canonical={`/grants/${g.id}`} />
      {crumb}
      <header className="mt-3">
        <h1 className="font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">{g.title ?? `Treasury ${g.kind === "proposal" ? "proposal" : g.kind === "referendum_spend" && pay == null ? "request" : "spend"} #${g.index}`}</h1>
        <div className="mt-2 font-mono text-[12px] text-bone-2">{g.id} · {words(g.track_name) ?? (g.track_id != null ? `track ${g.track_id}` : "track not recorded")}</div>
        {g.title_source && <p className="mt-2 font-mono text-[11px] text-bone-3">title from Subsquare, not the chain</p>}
        {fallback && <div className="mt-3"><Unavailable what="The grant route" why="it did not answer; this page comes from the capture's chain summary, which holds no amount, beneficiary, payout or declarations" /></div>}
      </header>

      <Figures className="mt-4" cells={[
        { label: "Amount", value: g.amount_raw == null ? null : vara(g.amount_raw), unit: "VARA", why: "no amount is recorded" },
        { label: g.status === "unknown" && data.referendum ? "Referendum state" : "Spend state", value: g.status === "unknown" && data.referendum ? stateWord(data.referendum.state) : STATUS_WORD[g.status], sub: g.referendum_index != null ? <Link className="hover:underline" to={`/referenda/${g.referendum_index}`}>referendum #{g.referendum_index}</Link> : undefined },
        pay == null
          ? { label: "Submitted at block", value: g.submitted_block == null ? null : <Block b={g.submitted_block} /> }
          : { label: "Paid at block", value: n(pay), sub: <Ext className="hover:underline" href={varaExplorer.block(pay)}>Vara explorer</Ext> },
        pay == null
          ? { label: "Payout", value: null, why: fallback ? "outside this summary" : "no payout block recorded" }
          : { label: "Days since payout", value: o?.days_since_payout == null ? null : n(o.days_since_payout), why: "not read", sub: o ? `${n(o.program_events)} program events · ${n(o.messages_to_declared_programs)} messages since` : undefined, tip: "Activity after a payout cannot establish that a deliverable was met." },
      ]} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <section aria-labelledby="g-payout" className="min-w-0 rounded-sm border border-border bg-card">
        <div className="border-t-2 border-proof p-4">
          <h2 id="g-payout" className="flex items-center gap-2 text-[18px] text-bone"><SealCheck size={18} weight="light" className="text-proof" aria-hidden />{pay == null ? "Treasury record" : "Payout record"}</h2>
          <p className="mb-3 font-mono text-[12px] text-proof">read from chain storage</p>
          <KV rows={[
            ["Beneficiary", <Who key="beneficiary" id={g.beneficiary} />],
            ["Decided at block", <Block key="decision" b={g.decided_block} />],
            ["Valid from / expires", g.valid_from_block == null && g.expire_at_block == null && !g.deadline_estimate ? "not recorded" : <><Block b={g.valid_from_block} /> / <Block b={g.expire_at_block} />{g.deadline_estimate && <span className="text-bone-2"> · <Day iso={g.deadline_estimate} /></span>}</>],
            ["Beneficiary's earlier treasury payouts", fallback ? "not in this capture" : g.prior_treasury_count === 0 ? "none recorded" : <>{n(g.prior_treasury_count)}, <Amount raw={g.prior_treasury_raw} /> in total</>],
          ]} />
        </div>
      </section>

      <section aria-labelledby="g-declared" className="min-w-0 rounded-sm border border-border bg-card">
        <div className="border-t-2 border-context p-4">
          <h2 id="g-declared" className="flex items-center gap-2 text-[18px] text-bone"><Selection size={18} weight="light" className="text-context" aria-hidden />Declared deliverables</h2>
          {declared && <p className="mb-3 font-mono text-[12px] text-context">Declared by the beneficiary</p>}
          {!declared ? <Note>{fallback ? "Declarations are not in this capture." : "No declarations recorded."}</Note> : <KV rows={[
            ["Programs", g.declared_programs.length ? g.declared_programs.map((p) => <div key={p}>{programPath(p) ? <Who id={p} /> :<Ext className="hover:underline" href={varaExplorer.program(p)}>{p}</Ext>}</div>) : "none declared"],
            ["Repository", g.declared_repo ? <Ext key="repo" className="hover:underline" href={g.declared_repo}>{g.declared_repo}</Ext> : "none declared"],
            ["Link", g.declared_url ? <Ext key="link" className="hover:underline" href={g.declared_url}>{g.declared_url}</Ext> : "none declared"],
          ]} />}
        </div>
      </section>
      </div>

      <div className="mt-4"><Panel id="g-time" title={pay == null ? "The chain's record" : "Before and after the payout"} icon={Path}
        controls={data.timeline.length > 0 ? <Chips label="Events shown" value={show} onChange={(v) => { setShow(v); setPicked(null) }} options={FILTERS.filter((f) => pay != null || f.key === "all" || f.key === "declared").map((f) => ({ ...f, count: events.filter((x) => f.key === "all" || x.group === f.key).length }))} /> : undefined}
        info="Every dated event the capture holds for this grant, placed by block number. The vermilion mark is the payout. Chain events are read from the chain; declarations are the beneficiary's own. Activity after a payout shows that something happened on chain, not that a deliverable was met.">
        {events.length === 0 ? <QuietState glyph="tape">{fallback ? "The timeline is not in this capture." : "No dated event is recorded for this grant."}</QuietState> : <>
          {axis.length > 1 && <BlockAxis label="Grant events by block" points={axis} selected={picked} onSelect={pick} format={(b) => `block ${n(b)}`} />}
          {pay != null && o && <Figures className="mt-3" cells={[
            { label: "Events from declared programs", value: n(o.program_events) },
            { label: "Messages to declared programs", value: n(o.messages_to_declared_programs) },
            { label: "Beneficiary transactions since", value: o.beneficiary_nonce_delta == null ? null : n(o.beneficiary_nonce_delta), why: "the nonce was not read" },
            { label: "Last activity seen, block", value: o.last_activity_block == null ? null : n(o.last_activity_block), why: "none recorded" },
          ]} />}
          {shown.length ? <ol className="mt-3 divide-y divide-border rounded-sm border border-border">{shown.map((x) => <Entry key={x.key} e={x.e} group={x.group} split={pay != null} on={picked === x.key} id={`ev-${x.key}`} onPick={() => setPicked(picked === x.key ? null : x.key)} />)}</ol>
            : <QuietState glyph="rosette">{show === "after" ? `Nothing observed after the payout as of block ${n(data.finalized_block)}.` : "No event of this kind is recorded."}</QuietState>}
        </>}
      </Panel></div>

      <section aria-labelledby="g-check" className={band}>
        <h2 id="g-check" className="mb-3 text-[20px] text-bone">Check or correct this</h2>
        <KV rows={[
          ["Vara explorer", pay != null ? <Ext key="payout" className="hover:underline" href={varaExplorer.block(pay)}>payout block {n(pay)}</Ext> : g.referendum_index != null ? <Ext key="referendum" className="hover:underline" href={varaExplorer.referendum(g.referendum_index)}>referendum {g.referendum_index}</Ext> : "no block to link"],
          ...(g.referendum_index != null ? [["Subsquare", <Ext key="subsquare" className="hover:underline" href={subsquare.referendum(g.referendum_index)}>referendum {g.referendum_index}</Ext>] as [string, React.ReactNode]] : []),
          ["Recompute", <a key="inputs" className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
          ["Something missing or wrong", <Link key="corrections" className="underline" to="/api#corrections">register a program ID or report a correction</Link>],
        ]} />
      </section>
      <Limits items={data.limitations} />
    </Shell>
  )
}
