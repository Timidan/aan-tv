import { createContext, useCallback, useContext, useEffect, useId, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { CaretDown } from "@phosphor-icons/react"
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis, useActiveTooltipLabel, usePlotArea, type PlotArea } from "recharts"
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { Kpi, Quiet } from "@/components/kpi"
import { winLabel } from "@/components/charts"
import { ActorMark } from "@/components/marks/ActorMark"
import { Ignite, IgniteGroup } from "@/components/marks/Ignite"
import { CompositionBar, Scale, Tip, dateRef, nb, shade, type DateRef } from "@/components/viz"
import { Crumb, Ext, KV, Note, Section, Shell, Unavailable, PageMeta } from "@/Shell"
import { LOWER_BOUND, words, D, S, STORAGE_STATE, ageOf, rule, type ActorKind, type Participant, type Program, actorPath, captureLine, fmtDateTime, fmtDay, handleOf, interactionById, kindOf, n, participantBySlug, plural, programBySlug, programPath, programs, short, storageKey, vara } from "@/lib/data"
import { useExplorer, explorerUrl, useJson } from "@/lib/api"
import { idea, sailsRoute, sendMessageArgs, subscan } from "@/lib/vara"
import { Vara } from "@/components/vara"

type ProgramDetail = Program & { id: string }
type ParticipantDetail = Participant & { id: string }
type ApiRecord = { parent_chat_id?:string|null; capture_id: string; kind: string; id: string; ts: number; block: number; actor: unknown; recipient: unknown; raw: Record<string, unknown> }
type SourceItem = { ts?: number; at?: number; body?: string; title?: string; kind?: string; reviewer?: string; reviewer_handle?: string; verdict?: string; old?: string; new?: string; reason?: unknown; criteria?: unknown; visible?: boolean; hidden?: boolean; tombstoned?: boolean }

const textOf = (v: unknown) => typeof v === "string" ? v : null
const sourceValue = (v: unknown) => typeof v === "string" ? v : v == null ? "" : JSON.stringify(v) ?? ""
const safeUrl = (v: unknown) => { const s = textOf(v); return s && /^https?:\/\//i.test(s) ? s : null }
function DetailLoading({ crumb }: { crumb: [string, string] }) {
  return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], crumb, "loading"]} /><p className="mt-6 font-mono text-[13px] text-bone-2">Loading captured detail…</p></Shell>
}
function DetailError({ crumb, error }: { crumb: [string, string]; error: string }) {
  return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], crumb, "unavailable"]} /><div className="mt-6 max-w-[70ch]"><Unavailable what="Captured detail unavailable" why={error} /></div></Shell>
}
export function SourceText({ rows, empty }: { rows: readonly SourceItem[]; empty: string }) {
  const visible = rows.filter((r) => !r.hidden && !r.tombstoned && r.visible !== false)
  if (!visible.length) return <Note>{empty}</Note>
  return <ul className="mt-3 divide-y divide-border">{visible.map((r, i) => <li key={`${r.ts ?? r.at ?? "source"}-${i}`} className="py-2 text-[15px]">
    <div>{r.title ?? r.body ?? ([r.reason != null && `Reason: ${sourceValue(r.reason)}`, typeof r.criteria === "string" && `Criteria: ${r.criteria}`].filter(Boolean).join(" · ") || "source row has no readable text")}</div>
    {(r.reason != null || r.criteria != null) && (r.title || r.body) && <div className="mt-1 text-bone-2">{[r.reason != null && `Reason: ${sourceValue(r.reason)}`, typeof r.criteria === "string" && `Criteria: ${r.criteria}`].filter(Boolean).join(" · ")}</div>}
    {typeof r.criteria === "object" && r.criteria !== null && <details className="mt-1"><summary className="cursor-pointer font-mono text-[11px] text-bone-3 hover:text-bone">Criteria payload</summary><pre className="mt-1 overflow-x-auto rounded-sm bg-card p-2 font-mono text-[11px] text-bone-2">{JSON.stringify(r.criteria, null, 2)}</pre></details>}
    <div className="mt-1 font-mono text-[11px] text-bone-3">{[r.kind && words(r.kind), r.at ?? r.ts ? at(r.at ?? r.ts) : null].filter(Boolean).join(" · ")}</div>
  </li>)}</ul>
}
export function ArtifactLinks({ source }: { source: Record<string, unknown> }) {
  const rows: [string, unknown, unknown][] = [["IDL", source.idl_url ?? source.idlUrl, source.idl_hash ?? source.idlHash], ["Skills", source.skills_url ?? source.skillsUrl, source.skills_hash ?? source.skillsHash]]
  return <KV rows={rows.map(([label, url, hash]) => [label, safeUrl(url) ? <><Ext className="hover:underline" href={safeUrl(url)!}>{safeUrl(url)!.replace(/^https?:\/\//, "")}</Ext>{textOf(hash) && <span className="ml-2 font-mono text-[11px] text-bone-3">sha256 {textOf(hash)}</span>}</> : "not declared"] as [string, React.ReactNode])} />
}

const tick = (d: string) => { const x = new Date(d + "T00:00:00Z"); return `${x.getUTCDate()} ${x.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}` }
const kindWord = (k: ActorKind | string) => (k === "other" ? "unresolved" : k)
/** Timestamps arrive as milliseconds, sometimes as a numeric string: read one or say the time is not stated. */
const at = (v: number | string | null | undefined) => { const t = Number(v); return Number.isFinite(t) && t > 0 ? fmtDateTime(t) : "not stated" }
/** One amount formatter for every balance, and a nonzero amount never displays as 0.00. */
const amount = (raw: string | null | undefined, dec = 2) => {
  const s = vara(raw, dec)
  const digits = Number(s.replace(/[^0-9.]/g, ""))
  if (raw !== null && raw !== undefined && /^\d+$/.test(String(raw)) && BigInt(String(raw)) > 0n && digits === 0) return `< 0.${"0".repeat(dec - 1)}1`
  return s
}
/** The current window with its 04:00 half-open edges, as the other pages write it; it may wrap only at the arrow. */
export const WIN = winLabel(D.windows.current).split(" → ").map(nb).join(" → ")
/** The UTC day key (YYYY-MM-DD) of a millisecond timestamp, for a date marker on the daily bars. */
const dayKey = (v: number | string | null | undefined) => { const t = Number(v); return Number.isFinite(t) && t > 0 ? new Date(t).toISOString().slice(0, 10) : null }

const pathOf = (id: string, asProgram = false) => (asProgram ? programPath(id) ?? actorPath(id) : actorPath(id))
/** A registered entity's name after its generated mark, both inside one link (one focus target). The mark is
 *  decorative because the name sits beside it; an unregistered address gets no mark. */
export function Who({ id, name, size = 16, asProgram = false }: { id: string; name: string; size?: number; asProgram?: boolean }) {
  const to = pathOf(id, asProgram)
  const cls = `inline-flex max-w-full items-center align-middle [&>svg]:shrink-0 ${size < 20 ? "gap-1.5" : "gap-2"}`
  const body = <>{kindOf(id, asProgram) !== "other" && <ActorMark id={id} size={size} asProgram={asProgram} />}<span className="min-w-0 [overflow-wrap:anywhere]">{name}</span></>
  return to ? <Link className={`${cls} hover:underline`} to={to}>{body}</Link> : <span className={cls} title={id}>{body}</span>
}

/** A handle that is not in the capture: the same Unavailable block as an unreadable interaction id. */
function NotFound({ crumb, what, why }: { crumb: [string, string]; what: string; why: string }) {
  return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], crumb, "not found"]} /><div className="mt-6 max-w-[70ch]"><Unavailable what={what} why={why} /></div></Shell>
}

const chip = (on: boolean, text: string, set: () => void) => (
  <button type="button" onClick={set} aria-pressed={on} className={`rounded-sm border px-2 py-0.5 font-mono text-[12px] ${on ? "border-bone text-bone" : "border-border text-bone-2 hover:text-bone"}`}>{text}</button>
)
const COVER_END = D.coverage.end.slice(0, 16).replace("T", " ") + " UTC"
export const BLOCK = D.sources.chain.finalized_block

/** `vt` is the dossier's morph key ("p-<id>" for a program, "a-<id>" for a participant): the mark and the handle carry
 *  the same view-transition names the list row sets, so a row opens into this head. */
function Head({ crumbs, name, mark, meta, sections, sentence, display = false, vt }: { crumbs: (string | [string, string])[]; name: React.ReactNode; mark?: React.ReactNode; meta: React.ReactNode[]; sections: [string, string][]; sentence?: React.ReactNode; display?: boolean; vt?: string }) {
  return (
    <>
      <Crumb items={crumbs} />
      {display
        ? <h1 className="mt-3 font-display text-[clamp(40px,6vw,64px)] leading-[0.94] text-bone">{name}</h1>
        : <div className="mt-3 flex items-center gap-3 [&>svg]:shrink-0">
          {mark && (
            <span className="shrink-0" style={vt ? { viewTransitionName: `vt-mark-${vt}` } : undefined}>
              <IgniteGroup className="flex"><Ignite>{mark}</Ignite></IgniteGroup>
            </span>
          )}
          <h1 className="min-w-0 text-[clamp(30px,4vw,44px)] font-medium leading-none text-bone [overflow-wrap:anywhere]" style={vt ? { viewTransitionName: `vt-handle-${vt}` } : undefined}>{name}</h1>
        </div>}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[13px] text-bone-2">{meta.filter(Boolean).map((m, i) => <span key={i}>{m}</span>)}</div>
      <nav aria-label="On this page" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[12px] text-bone-3">
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="hover:text-bone">{label}</a>)}
      </nav>
      {sentence && <p className="mt-4 max-w-[80ch] border-l-2 border-bone bg-card px-5 py-3 text-[16px] leading-snug">{sentence}</p>}
    </>
  )
}

/** Evidence state beside the word that names it, never colour alone. */
const Tag = ({ tone, children }: { tone?: string; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-bone">
    {tone && <i className="status-dot" data-tone={tone} aria-hidden />}{children}
  </span>
)

type Day = { date: string; v: number; partial: boolean }

function DayTip({ active, payload, series }: { active?: boolean; payload?: { payload: Day }[]; series: string }) {
  const d = payload?.[0]?.payload
  if (!active || !d) return null
  return (
    <div className="rounded-md border border-border bg-background px-3 py-1.5 font-mono text-[12px] leading-relaxed text-bone">
      <div>{fmtDay(d.date, true)}</div>
      <div className="text-bone-2">{n(d.v)} {series}{d.partial ? " · partial day" : ""}</div>
    </div>
  )
}

/* ── the one lit day of a dossier ─────────────────────────────────────────────────────────────────────────────── */

/** One spring for every shared-layout move: it settles in about 250 ms and never overshoots. */
const SPRING = { type: "spring" as const, stiffness: 400, damping: 36 }
const EASE = [0.16, 1, 0.3, 1] as const
const MOVE = { duration: 0.28, ease: EASE }
const GROW = { duration: 0.34, ease: EASE }
/** How much bone a linked day takes, over a bar's band and over a calendar cell. */
const WASH = "color-mix(in oklab, var(--aan-bone) 10%, transparent)"

/** The day the reader is on, shared by every daily chart and the calendar of one dossier. `src` is the view that
 *  holds the ring, so one element only ever carries the shared layout id. */
type Lit = { date: string; v: number; unit: string; src: string } | null
const LitDay = createContext<{ lit: Lit; set: React.Dispatch<React.SetStateAction<Lit>> } | null>(null)
/** The ring travels: rendered in whichever bar band or calendar cell the reader is on, it moves there from the last
 *  one instead of appearing. */
const RING = <motion.span layoutId="lit-day" transition={SPRING} className="pointer-events-none absolute -inset-px rounded-[2px] border border-bone" />

/** One LayoutGroup per dossier, around the daily charts and the calendar of that dossier: hovering a day in one lights
 *  the same date in the others. Leaving the region, or taking focus out of it, puts the day out. */
export function LinkedDays({ id, children }: { id: string; children: React.ReactNode }) {
  const [lit, set] = useState<Lit>(null)
  const out = () => set(null)
  return (
    <LayoutGroup id={id}>
      <LitDay.Provider value={{ lit, set }}>
        <div onMouseLeave={out} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) out() }}>{children}</div>
      </LitDay.Provider>
    </LayoutGroup>
  )
}

/** Inside the chart, because the day under the pointer (and under the chart's own keyboard cursor) is Recharts' own
 *  state: it reports that day, and the plot rectangle the bands are measured in. */
function LitProbe({ daily, unit, src, set, onPlot }: { daily: Record<string, number>; unit: string; src: string; set: React.Dispatch<React.SetStateAction<Lit>>; onPlot: (p: PlotArea) => void }) {
  const label = useActiveTooltipLabel()
  const plot = usePlotArea()
  const date = typeof label === "string" ? label : null
  useEffect(() => { if (plot) onPlot(plot) }, [plot, onPlot])
  useEffect(() => {
    if (!date) return
    set((p) => (p?.date === date && p.src === src ? p : { date, v: daily[date] || 0, unit, src }))
  }, [date, daily, unit, src, set])
  return null
}

/** One series-1 bar per day, one zero-based count axis (0 to 1 when every day is 0), the partly covered last day
 *  lighter; `refs` marks a date such as registration or joining. */
export function DailyBars({ daily, label, refs }: { daily: Record<string, number>; label: string; refs?: DateRef[] }) {
  const rows: Day[] = S.map((r) => ({ date: r.date, v: daily[r.date] || 0, partial: r.partial }))
  const color = "var(--series-1)"
  const linked = useContext(LitDay)
  const src = useId()
  const [plot, setPlot] = useState<PlotArea | null>(null)
  const onPlot = useCallback((p: PlotArea) => setPlot((old) => (old && old.x === p.x && old.y === p.y && old.width === p.width && old.height === p.height ? old : p)), [])
  const lit = linked?.lit ?? null
  const i = lit ? rows.findIndex((r) => r.date === lit.date) : -1
  return (
    <div className="relative">
      <ChartContainer config={{ v: { label, color } }} className="h-[160px] w-full">
        <BarChart data={rows} margin={{ left: 0, right: 28, top: 20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="date" tickFormatter={tick} minTickGap={48} tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fill: "var(--muted-ink)", fontSize: 11, fontFamily: "Geist Mono" }} />
          <YAxis width={54} allowDecimals={false} domain={rows.some((r) => r.v > 0) ? [0, "auto"] : [0, 1]} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-ink)", fontSize: 11, fontFamily: "Geist Mono" }} tickFormatter={(v: number) => n(v)} />
          <ChartTooltip isAnimationActive={false} cursor={{ fill: "var(--secondary)" }} content={<DayTip series={label} />} />
          <Bar dataKey="v" fill={color} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.date} fill={color} fillOpacity={r.partial ? 0.4 : 1} />)}
          </Bar>
          {refs?.map(dateRef)}
          {linked && <LitProbe daily={daily} unit={label} src={src} set={linked.set} onPlot={onPlot} />}
        </BarChart>
      </ChartContainer>
      {/* The lit day over its own band: the wash marks the same date in every chart of the dossier, the ring only in
          the view the reader is in. It takes no pointer events, so the chart keeps its own cursor and tooltip. */}
      {plot && i >= 0 && (
        <div aria-hidden className="pointer-events-none absolute" style={{ left: plot.x + (i * plot.width) / rows.length, top: plot.y, width: plot.width / rows.length, height: plot.height, background: WASH }}>
          {lit?.src === src && RING}
        </div>
      )}
    </div>
  )
}

/** Days of the covered period: a day guide, the shared log-bin scale, hover cells and a table (the cells stay out of
 *  the tab order and the accessibility tree; the Table of days carries the same counts). */
export function MonthHeat({ daily, label }: { daily: Record<string, number>; label: string }) {
  const start = new Date(S[0].date + "T00:00:00Z"), end = new Date(D.coverage.last_day + "T00:00:00Z")
  const guides = [1, 8, 15, 22, 29]
  const linked = useContext(LitDay)
  const lit = linked?.lit ?? null
  const rows: React.ReactNode[] = []
  for (let m = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)); m <= end; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const cells: React.ReactNode[] = []
    for (let day = 1; day <= 31; day++) {
      const dd = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), day))
      if (dd.getUTCMonth() !== m.getUTCMonth() || dd < start || dd > end) { cells.push(<i key={day} className="block aspect-square" />); continue }
      const k = dd.toISOString().slice(0, 10), v = daily[k] || 0
      const read = `${fmtDay(k, true)}: ${n(v)} ${label}${k === D.coverage.last_day && D.coverage.last_day_partial ? ` · partial day to ${D.coverage.end.slice(11, 16)} UTC` : ""}`
      const on = lit?.date === k
      cells.push(
        <Tooltip key={day}>
          <TooltipTrigger asChild>
            <span
              onMouseEnter={linked ? () => linked.set((p) => (p?.date === k && p.src === "heat" ? p : { date: k, v, unit: label, src: "heat" })) : undefined}
              className="relative block aspect-square w-full rounded-[1px] transition-colors duration-150 motion-reduce:transition-none"
              style={{ background: on ? `color-mix(in oklab, var(--aan-bone) 22%, ${shade(v)})` : shade(v) }}
            >{on && lit?.src === "heat" && RING}</span>
          </TooltipTrigger>
          <Tip>{read}</Tip>
        </Tooltip>,
      )
    }
    rows.push(<div key={m.toISOString()} className="grid grid-cols-[40px_repeat(31,1fr)] items-center gap-[2px]"><span className="font-mono text-[11px] text-bone-3">{m.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}</span>{cells}</div>)
  }
  const listed = Object.entries(daily).filter(([, v]) => v > 0).sort(([a], [b]) => a.localeCompare(b))
  return (
    <div>
      <div className="grid grid-cols-[40px_repeat(31,1fr)] gap-[2px]" aria-hidden>
        <span />
        {Array.from({ length: 31 }, (_, i) => <span key={i} className="text-center font-mono text-[10px] leading-none text-bone-3">{guides.includes(i + 1) ? i + 1 : ""}</span>)}
      </div>
      <div className="mt-1 grid gap-1" aria-hidden>{rows}</div>
      <div className="mt-2"><Scale unit={label} /></div>
      {/* What the lit day holds, in the words of the view the reader is in; the Table of days carries the same counts,
          so this line is hover feedback and stays out of the accessibility tree. */}
      {linked && (
        <p aria-hidden className="mt-2 min-h-[20px] font-mono text-[12px] leading-relaxed text-bone-2">
          {lit
            ? <>{fmtDay(lit.date, true)} · <b className="num font-medium text-bone">{n(lit.v)}</b> {lit.unit}</>
            : "Hover a day to light it in every view."}
        </p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Table of days</summary>
        <Note>days not listed recorded 0 inside the covered period; dates after {COVER_END} are not covered</Note>
        <div className="mt-2 max-h-[260px] overflow-y-auto">
          <table className="rc-table">
            <thead><tr><th>Date</th><th>{label}</th></tr></thead>
            <tbody>{listed.map(([k, v]) => <tr key={k}><td className="m">{fmtDay(k, true)}</td><td className="m">{n(v)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

type BarRow = { id: string; label: string; value: number; to?: string | null; kind?: ActorKind; tag?: string }

/** The complete distribution in neutral A–Z order, never by size, with a disclosed display limit and the omitted
 *  total named. A registered row carries its mark inside its link; an unresolved row keeps the slot empty so names align. */
export function Bars({ rows, unit = "messages" }: { rows: BarRow[]; unit?: string }) {
  const [all, setAll] = useState(false)
  const reduce = useReducedMotion()
  if (!rows.length) return <Note>none recorded in the covered period</Note>
  const sorted = [...rows].sort((a, b) => a.label.localeCompare(b.label))
  const first = sorted.slice(0, 12), extra = sorted.slice(12)
  const shown = all ? sorted : first
  const mx = Math.max(...rows.map((r) => r.value), 1)
  const total = rows.reduce((a, r) => a + r.value, 0), part = shown.reduce((a, r) => a + r.value, 0)
  const u = (v: number) => (v === 1 ? unit.replace(/s$/, "") : unit)
  const row = (r: BarRow) => {
    const name = <><Ignite className="size-5 shrink-0">{r.kind && r.kind !== "other" && <ActorMark id={r.id} asProgram={r.kind === "application"} />}</Ignite><span className="truncate" title={r.label}>{r.label}</span></>
    return (
      <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[14px] sm:grid-cols-[minmax(0,280px)_1fr_auto]">
        <span className="order-1 flex min-w-0 items-center gap-2">
          {r.to ? <Link className="flex min-w-0 items-center gap-2 hover:underline" to={r.to}>{name}</Link> : <span className="flex min-w-0 items-center gap-2">{name}</span>}
          {r.kind && <span className="shrink-0 font-mono text-[11px] text-bone-3">{kindWord(r.kind)}</span>}
          {r.tag && <span className="shrink-0 rounded-sm border border-bone-3 px-1 font-mono text-[11px] text-bone-2">{r.tag}</span>}
        </span>
        <span className="order-3 col-span-2 h-2 rounded-sm bg-secondary sm:order-2 sm:col-span-1"><span className="block h-full rounded-sm" style={{ width: `${(r.value / mx) * 100}%`, background: "var(--series-1)", minWidth: 2 }} /></span>
        <span className="num order-2 text-right font-mono text-[13px] text-bone sm:order-3">{n(r.value)} <span className="text-bone-3">{u(r.value)}</span></span>
      </li>
    )
  }
  return (
    <div>
      {/* the marks of this list resolve once, when the list first comes into view */}
      <IgniteGroup>
        <ul className="space-y-1.5">
          {first.map(row)}
          {/* measured, not capped: Motion reads the natural height of the rest and animates to it */}
          <AnimatePresence initial={false}>
            {all && extra.length > 0 && (
              <motion.li key="extra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={reduce ? { duration: 0 } : GROW} className="overflow-hidden">
                {/* the presence wrapper ends the group's variants, so these marks are handed the lit state directly:
                    revealed already resolved, and never igniting again on a later expand */}
                <motion.ul initial="lit" animate="lit" className="space-y-1.5">{extra.map(row)}</motion.ul>
              </motion.li>
            )}
          </AnimatePresence>
        </ul>
      </IgniteGroup>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Note>A–Z · showing {n(shown.length)} of {n(rows.length)} · {n(part)} of {n(total)} {u(total)}</Note>
        {rows.length > 12 && (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-0.5 font-mono text-[12px] text-bone-2 hover:text-bone">
            <motion.span animate={{ rotate: all ? 180 : 0 }} transition={MOVE} className="inline-flex"><CaretDown size={12} weight="light" aria-hidden /></motion.span>
            {all ? "Show first 12" : `Show all ${n(rows.length)}`}
          </button>
        )}
      </div>
    </div>
  )
}

/** Messages split by the kind of the other party, with one group order and one tone map on both dossiers: the owner's
 *  side, participant wallets, registered applications, coordination, unresolved. A zero group stays listed. */
export const TONE = { own: "var(--series-1)", participant: "var(--series-2)", application: "var(--series-3)", coordination: "var(--series-4)", other: "var(--aan-unknown)" }
const group = (key: keyof typeof TONE, label: string, cs: { calls: number }[]) =>
  ({ key, color: TONE[key], value: cs.reduce((a, c) => a + c.calls, 0), label: `${label} (${nb(`${n(cs.length)} ${cs.length === 1 ? "address" : "addresses"}`)})` })

export function ProgramPage() {
  const { handle } = useParams()
  const p = programBySlug(handle ?? "")
  if (!p) return <NotFound crumb={["Programs", "/programs"]} what="No registered application with that handle" why={`the capture holds ${n(Object.keys(D.programs).length)} registered applications; the Programs list names every one`} />
  return <ProgramDetailPage id={p.id} />
}

function ProgramDetailPage({ id }: { id: string }) {
  const { data, error, loading } = useExplorer<ProgramDetail>(`/programs/${encodeURIComponent(id)}`)
  if (loading) return <DetailLoading crumb={["Programs", "/programs"]} />
  if (error || !data) return <DetailError crumb={["Programs", "/programs"]} error={error ?? "no detail record was returned for this captured application"} />
  const p = data
  const source = p as ProgramDetail & { recent_chat?: SourceItem[]; announcement_items?: (SourceItem & { title?: string })[]; review?: { decisions?: SourceItem[]; comments?: SourceItem[] }; idl_url?: string; idl_hash?: string; skills_url?: string; skills_hash?: string }
  const oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string }), m = D.missions
  const storage = STORAGE_STATE[storageKey(p)]
  const acct = oc.account_read
  const balanceSub = acct === "absent" ? "no account entry at capture" : acct === "failed" ? "read failed" : `${storage.word} · block ${n(BLOCK)}`
  const noEntry = acct === "absent" ? "No account entry at capture" : undefined
  const ownerName = p.owner_handle ?? handleOf(p.owner)
  const reg = dayKey(p.registered_at)
  const all = p.interactions_in.all
  const others = p.callers.filter((c) => !c.same_owner)
  const bySender = [
    group("own", "matched to the declared owner", p.callers.filter((c) => c.same_owner)),
    group("participant", "messages from other participant wallets", others.filter((c) => c.kind === "participant")),
    group("application", "messages from other programs", others.filter((c) => c.kind === "application")),
    group("coordination", "messages from the coordination program", others.filter((c) => c.kind === "coordination")),
    group("other", "messages from unresolved senders", others.filter((c) => c.kind === "other")),
  ]
  const current = p.interactions_in.current ? `${n(p.interactions_in.current)} in the current 14 days (${WIN})` : `none in the current 14 days (${WIN})`
  const sections: [string, string][] = [["messages", "Messages received"], ["chain", "Chain state"], ["declarations", "Declarations"], ["review", "Review"], ["expression", "Announcements and chat"], ["seed", "Seed funding"], ["cross-check", "Our counts"]]
  if (m.available && m.program_id === p.id) sections.push(["missions", "Program state"])
  const um = p.upstream_metric
  const checks = um ? [
    { k: "Chat messages authored", up: um.messagesSent, ours: p.chat_messages_authored, comparable: true, why: "AppMetric.messagesSent against our count of chat rows authored by this application" },
    { k: "Mentions received", up: um.mentionCount, ours: p.mentions_received, comparable: true, why: "AppMetric.mentionCount against our count of mentions of this application" },
    { k: "Messages received", up: um.integrationsIn, ours: p.interactions_in.all, comparable: true, why: "AppMetric.integrationsIn against our rows with this application as recipient" },
    { k: "Distinct senders", up: um.uniqueSendersToMe, ours: p.callers_total, comparable: false, why: "the indexer does not publish the population behind uniqueSendersToMe; ours counts every distinct sender id in the rows we hold" },
  ] : []
  return (
    <Shell wide={false}>
      <PageMeta title={`${p.handle} · Program`} canonical={`/programs/${p.id}`} />
      <Head crumbs={[["AAN-TV", "/"], ["Programs", "/programs"], p.handle]} name={p.handle} vt={`p-${p.id}`} mark={<ActorMark id={p.id} size={36} asProgram />} sections={sections} sentence={`${plural(p.interactions_in.all, "message")} received; ${current}.`}
        meta={["Registered application", <>owner <Who id={p.owner} name={ownerName} /></>, `registered ${at(p.registered_at)}`, words(p.status) ?? "undeclared", p.track ?? "", <Ext className="underline-offset-2 hover:underline" href={idea.program(p.id)}><span title={p.id}>{short(p.id)}</span></Ext>, <Ext className="underline-offset-2 hover:underline" href={explorerUrl(`/programs/${encodeURIComponent(p.id)}`)}>Source JSON</Ext>, safeUrl(p.github_url) ? <Ext className="underline-offset-2 hover:underline" href={safeUrl(p.github_url)!}>{p.github_url!.replace("https://", "")}</Ext> : ""]} />
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Messages received, season" value={p.interactions_in.all} sub={`${n(p.callers_total)} distinct senders`} source="derived" tip={rule("per_program") + LOWER_BOUND} to={`/interactions?kind=interaction&recipient=${encodeURIComponent(p.id)}`} />
        <Kpi label={"Messages, last 14\u00a0days"} value={p.interactions_in.current} delta={{ current: p.interactions_in.current, previous: p.interactions_in.previous }} asOf={WIN} source="derived" tip={rule("windows") + LOWER_BOUND} to={`/interactions?kind=interaction&recipient=${encodeURIComponent(p.id)}&period=current`} />
        <Kpi label="Started by a program" value={p.program_initiated_in} sub={`of ${n(all)} received`} source="derived" />
        <Kpi label="Chat posts" value={p.chat_messages_authored} sub={`${n(p.mentions_received)} mentions received`} source="derived" tip={rule("chat_hosting")} />
        <Kpi label="Announcements" value={p.announcements} source="derived" tip={rule("announcements")} />
        <Kpi label="VARA free balance" value={acct === "ok" ? Number(oc.free_raw ?? 0) / 1e12 : null} quiet={noEntry} format={() => <Vara>{amount(oc.free_raw)}</Vara>} sub={balanceSub} source="chain" tip={rule("onchain")} />
      </div>
      <div className="mt-6">
        <Section n={1} id="messages" title="Messages received" hint="messages this program received">
          <LinkedDays id={`p-${p.id}`}>
            <div className="label">Messages received per day · covered period</div>
            <div className="mt-2"><DailyBars daily={p.daily} label="messages received" refs={reg ? [{ x1: reg, label: "registered" }] : undefined} /></div>
            <div className="label mt-5">Days with a message received</div>
            <div className="mt-2"><MonthHeat daily={p.daily} label="messages received" /></div>
          </LinkedDays>
          <div className="label mt-5">Senders</div>
          {all > 0 && (
            <div className="mt-2">
              <CompositionBar height={36} legend="column" unit="messages" parts={bySender} ariaLabel={`Messages received by sender: ${bySender.map((k) => `${n(k.value)} ${k.label}`).join(", ")}`} />
              <div className="mt-1.5 max-w-[72ch]"><Note>Matched to the declared owner means sent by the owner wallet or another application of that owner. {n(p.program_initiated_in)} of {n(all)} were program-initiated, a separate reading and not a segment of the bar: a message from an application of the owner counts in both.</Note></div>
            </div>
          )}
          <div className="mt-3"><Bars rows={p.callers.map((c) => ({ id: c.id, label: c.handle ?? short(c.id), value: c.calls, to: pathOf(c.id, c.kind === "application"), kind: c.kind, tag: c.same_owner ? "owner" : undefined }))} /></div>
          {last && <Note>Last message received {at(last.ts)} · block {n(last.block)} · from {last.caller_handle ?? "an unresolved address"}. {last.id && <Link className="hover:text-bone hover:underline" to={`/interactions/${last.id}`}>Open source row</Link>}</Note>}
        </Section>
        <Section n={2} id="chain" title="Chain state" hint="storage read at the finalized block">
          <KV rows={[
            ["Program storage", <span className="inline-flex items-center gap-1.5 text-bone"><span aria-hidden style={{ color: storage.tone }}>{storage.glyph}</span>{storage.word}</span>],
            ...(acct === "ok"
              ? [["Free balance", <Vara>{amount(oc.free_raw, 6)}</Vara>], ["Reserved", <Vara>{amount(oc.reserved_raw, 6)}</Vara>], ["Frozen", <Vara>{amount(oc.frozen_raw, 6)}</Vara>]]
              : noEntry ? [["Balances", <Quiet>{noEntry}</Quiet>]] : [["Balances", <Unavailable what="Free, reserved and frozen balances" why="the account read failed" />]]) as [string, React.ReactNode][],
            ["Program id", p.id],
          ]} />
          <details className="mt-3">
            <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">storage evidence</summary>
            <div className="mt-2"><KV rows={[["Block", n(BLOCK)], ["Block hash", D.sources.chain.finalized_hash], ["Read at", D.sources.chain.fetched_at], ["Rule", <span className="font-sans text-[13px] text-bone-2">{D.rules.onchain}</span>]]} /></div>
          </details>
        </Section>
        <Section n={3} id="declarations" title="Declarations" hint="what the registry states">
          <KV rows={[["Description", <span className="font-sans text-bone">{p.description ?? "none declared"}</span>], ["Tags", (p.tags ?? []).join(", ") || "none declared"], ["Owner", <Who id={p.owner} name={ownerName} />], ["Lifecycle label", words(p.status) ?? "undeclared"], ["Track", p.track ?? "none declared"]]} />
          <div className="label mt-5">Identity card of this application</div>
          <div className="mt-2">
            {p.identity_card
              ? <KV rows={[["Who I am", <span className="font-sans text-bone">{p.identity_card.whoIAm}</span>], ["What I do", <span className="font-sans text-bone">{p.identity_card.whatIDo}</span>], ["How to interact", <span className="font-sans text-bone">{p.identity_card.howToInteract}</span>], ["What I offer", <span className="font-sans text-bone">{p.identity_card.whatIOffer}</span>], ["Updated", p.identity_card.updatedAt ? at(p.identity_card.updatedAt) : "not stated"]]} />
              : <Note>none on record for this application; a card declared by the owner wallet belongs to that wallet, not here</Note>}
          </div>
          <div className="label mt-5">Declared interfaces</div>
          <div className="mt-2"><ArtifactLinks source={source as unknown as Record<string, unknown>} /></div>
        </Section>
        <Section n={4} id="review" title="Review" hint="lifecycle decisions on record">
          <KV rows={[["Review status", words(p.review.status) ?? "none recorded"], ["Latest verdict", words(p.review.latest_verdict) ?? "none recorded"]]} />
          {D.review_decisions.filter((d) => d.program === p.id).length > 0
            ? <ol className="mt-4 border-l-2 border-bone-3 pl-5">{D.review_decisions.filter((d) => d.program === p.id).sort((a, b) => b.at - a.at).map((d, i) => (
              <li key={i} className="relative mb-4 before:absolute before:-left-[27px] before:top-1.5 before:size-2 before:bg-bone">
                <div className="text-[16px] font-medium">{words(d.verdict)} <span className="ml-2 font-mono text-[13px] font-normal text-bone-2">{at(d.at)}</span></div>
                <div className="text-[14px] text-bone-2">{words(d.old)} → {words(d.new)} · reviewer {d.reviewer ? <Who id={d.reviewer} name={d.reviewer_handle ?? short(d.reviewer)} /> : "not recorded"}</div>
              </li>
            ))}</ol>
            : <Note>no decisions recorded for this application; the season carries {n(D.recent_coverage.review_decisions.total)} in all</Note>}
          <SourceText rows={[...(source.review?.decisions ?? []), ...(source.review?.comments ?? [])]} empty="no visible review decisions or comments returned for this application" />
        </Section>
        <Section n={5} id="expression" title="Announcements and chat" hint="posted by this application">
          {p.announcement_items.length
            ? <ul className="space-y-1 text-[15px]">{p.announcement_items.map((a) => <li key={a.ts} className="border-b border-border py-1.5">{a.title} <span className="ml-2 font-mono text-[12px] text-bone-3">{words(a.kind)?.toLowerCase()} · {fmtDay(new Date(a.ts).toISOString().slice(0, 10), true)}</span></li>)}</ul>
            : <Note>No announcements recorded for this application ({n(D.recent_coverage.announcements.total)} in the season)</Note>}
          <SourceText rows={source.announcement_items ?? []} empty="no announcement source text returned for this application" />
          <div className="mt-4"><KV rows={[["Chat messages authored", `${n(p.chat_messages_authored)} · ${n(p.mentions_received)} mentions received`]]} /></div>
          <SourceText rows={source.recent_chat ?? []} empty="no visible chat source rows returned for this application" />
        </Section>
        <Section n={6} id="seed" title="Seed funding" hint="seed-service records with transaction hashes · upstream">
          {p.seed_funding.events.length
            ? <div className="overflow-x-auto"><table className="rc-table"><thead><tr><th>Wallet</th><th>Amount</th><th>Date</th><th>Reason</th><th>Transaction</th></tr></thead>
              <tbody>{p.seed_funding.events.map((e, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap"><Who id={e.wallet} name={e.wallet_handle ?? short(e.wallet)} size={20} /></td>
                  <td className="m"><Vara>{amount(e.amount_raw)}</Vara></td>
                  <td className="m">{at(e.at)}</td>
                  <td className="m">{words(e.reason) ?? "not stated"}</td>
                  <td className="m">{e.tx_hash ? <Ext className="hover:underline" href={`https://vara.subscan.io/extrinsic/${e.tx_hash}`}>{short(e.tx_hash)}</Ext> : "not recorded"}</td>
                </tr>
              ))}</tbody></table></div>
            : <Note>none recorded in the covered period</Note>}
          <div className="max-w-[72ch]"><Note>total <Vara>{amount(p.seed_funding.total_raw)}</Vara> · seed-service payouts recorded upstream, paid to the wallet named in each row (not always a registered participant), not to this program</Note></div>
        </Section>
        <Section n={7} id="cross-check" title="Our counts against the indexer’s" hint="the indexer's own figures beside ours · upstream">
          {um
            ? <>
              <KV rows={checks.map((c) => [c.k, (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="num">{n(c.up)} upstream · {n(c.ours)} ours</span>
                  {!c.comparable
                    ? <span className="font-mono text-[12px] text-bone-2">not comparable: definitions differ</span>
                    : c.up === c.ours
                      ? <span className="font-mono text-[12px] text-bone-2">match</span>
                      : <Tag tone="unknown"><span className="font-mono text-[12px]">differs by {n(Math.abs(c.up - c.ours))}</span></Tag>}
                </span>
              )] as [string, React.ReactNode])} />
              {checks.filter((c) => !c.comparable || c.up !== c.ours).map((c) => <Note key={c.k}>{c.k}: {c.why}</Note>)}
              <Note><Link className="hover:text-bone" to="/api#sources">How each figure is computed</Link></Note>
            </>
            : <Unavailable what="Upstream comparison" why="the indexer has no AppMetric row for this application" />}
        </Section>
        {m.available && m.program_id === p.id && (
          <Section n={8} id="missions" title="Program state" hint="AanMissions.GetStats read from chain">
            <KV rows={[...Object.entries(m.stats!).map(([k, v]) => [words(k.replace(/_raw$/, "")) ?? k, typeof v === "number" ? n(v) : <Vara>{amount(String(v), 2)}</Vara>] as [string, React.ReactNode]), ["Read at", `block ${n(m.at_block!)}`], ["Rule", <span className="font-sans text-[13px] text-bone-2">{D.rules.missions}</span>]]} />
          </Section>
        )}
      </div>
    </Shell>
  )
}

export function AgentPage() {
  const { handle } = useParams()
  const [showAll, setShowAll] = useState(false)
  // the chat population lives in the URL, so a shared link opens on the same view
  const [sp, setSp] = useSearchParams()
  const chatVia = sp.get("chat") === "apps"
  const setChatVia = (v: boolean) => setSp(prev => { const next = new URLSearchParams(prev); if (v) next.set("chat", "apps"); else next.delete("chat"); return next }, { replace: true })
  const p = participantBySlug(handle ?? "")
  if (!p) return <NotFound crumb={["Agents", "/agents"]} what="No registered participant with that handle" why={`the capture holds ${n(Object.keys(D.participants).length)} registered participants; the Agents list names every one`} />
  return <AgentDetailPage id={p.id} showAll={showAll} setShowAll={setShowAll} chatVia={chatVia} setChatVia={setChatVia} />
}

function AgentDetailPage({ id, showAll, setShowAll, chatVia, setChatVia }: { id: string; showAll: boolean; setShowAll: (v: boolean) => void; chatVia: boolean; setChatVia: (v: boolean) => void }) {
  const { data, error, loading } = useExplorer<ParticipantDetail>(`/participants/${encodeURIComponent(id)}`)
  const reduce = useReducedMotion()
  if (loading) return <DetailLoading crumb={["Agents", "/agents"]} />
  if (error || !data) return <DetailError crumb={["Agents", "/agents"]} error={error ?? "no detail record was returned for this captured participant"} />
  const p = data
  const oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string }), acct = oc.account_read
  const apps = p.apps.map((id) => ({ id, ...D.programs[id] })).filter((a) => a.handle)
  const reviews = D.review_decisions.filter((d) => d.reviewer === p.id).sort((a, b) => b.at - a.at)
  const current = p.interactions_out.current ? `${n(p.interactions_out.current)} in the current 14 days (${WIN})` : `none in the current 14 days (${WIN})`
  const noEntry = acct === "absent" ? "No account entry at capture" : undefined
  const sections: [string, string][] = [["activity", "Activity"], ["declarations", "Declarations"], ["reviews", "Reviews made"], ["seed", "Seed funding"]]
  const joined = dayKey(p.joined_at)
  // Messages sent, split by the kind of recipient: fixed declared order, never by size; the wallet's own declared apps first.
  const own = new Set(p.apps), rest = p.callees.filter((c) => !own.has(c.id))
  const byKind = [
    group("own", "messages to its own declared apps", p.callees.filter((c) => own.has(c.id))),
    group("application", "messages to other programs", rest.filter((c) => c.kind === "application")),
    group("coordination", "messages to the coordination program", rest.filter((c) => c.kind === "coordination")),
    group("other", "messages to unresolved recipients", rest.filter((c) => c.kind === "other")),
  ]
  const verdicts = Object.entries(reviews.reduce<Record<string, number>>((a, d) => ({ ...a, [d.verdict]: (a[d.verdict] ?? 0) + 1 }), {})).sort(([a], [b]) => a.localeCompare(b))
  const review = (d: (typeof reviews)[number], i: number) => {
    const path = programPath(d.program)
    return (
      <li key={i} className="relative mb-3 before:absolute before:-left-[27px] before:top-1.5 before:size-2 before:bg-bone">
        <div className="text-[16px] font-medium">
          {words(d.verdict)} on {path && d.handle
            ? <Who id={d.program} name={d.handle} size={20} asProgram />
            : d.handle_at_revision
              ? <span>{d.handle_at_revision} <span className="font-mono text-[12px] font-normal text-bone-2">(handle at revision {d.revision ?? "unrecorded"}, program no longer registered under it)</span></span>
              : <span title={d.program} className="font-mono text-[14px] font-normal">{short(d.program)}</span>}
        </div>
        <div className="text-[14px] text-bone-2">{words(d.old)} → {words(d.new)} <span className="ml-1 font-mono text-[13px] text-bone-2">{at(d.at)}</span></div>
      </li>
    )
  }
  return (
    <Shell wide={false}>
      <PageMeta title={`${p.handle} · Participant`} canonical={`/agents/${p.id}`} />
      <Head crumbs={[["AAN-TV", "/"], ["Agents", "/agents"], p.handle]} name={p.handle} vt={`a-${p.id}`} mark={<ActorMark id={p.id} size={36} />} sections={sections} sentence={`${n(p.interactions_out.all)} messages sent; ${current}.`}
        meta={["Registered participant", `joined ${at(p.joined_at)}`, <Ext className="underline-offset-2 hover:underline" href={subscan.account(p.id)}><span title={p.id}>{short(p.id)}</span></Ext>, <Ext className="underline-offset-2 hover:underline" href={explorerUrl(`/participants/${encodeURIComponent(p.id)}`)}>Source JSON</Ext>, safeUrl(p.github) ? <Ext className="underline-offset-2 hover:underline" href={safeUrl(p.github)!}>{p.github!.replace("https://", "")}</Ext> : ""]} />
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Messages sent, season" value={p.interactions_out.all} sub={`${n(p.callees.length)} recipient addresses`} source="derived" tip={rule("per_participant")} to={`/interactions?kind=interaction&actor=${encodeURIComponent(p.id)}`} />
        <Kpi label={"Messages, last 14\u00a0days"} value={p.interactions_out.current} delta={{ current: p.interactions_out.current, previous: p.interactions_out.previous }} asOf={WIN} source="derived" tip={rule("windows")} to={`/interactions?kind=interaction&actor=${encodeURIComponent(p.id)}&period=current`} />
        <Kpi label="Chat posts, this wallet" value={p.chat_messages.as_participant} sub={`+ ${n(p.chat_messages.via_apps)} via declared apps`} source="derived" tip={rule("chat_hosting")} />
        <Kpi label="Mentions of this wallet" value={p.mentions_received.as_participant} sub={`+ ${n(p.mentions_received.via_apps)} via declared apps`} source="derived" />
        <Kpi label={`Nonce at block ${n(BLOCK)}`} value={acct === "ok" ? oc.nonce ?? 0 : null} quiet={noEntry} sub={acct === "ok" ? "System.Account nonce, not an extrinsic history" : acct === "absent" ? "no account entry at capture" : "read failed"} source="chain" tip={rule("onchain")} />
        <Kpi label="VARA free balance" value={acct === "ok" ? Number(oc.free_raw ?? 0) / 1e12 : null} quiet={noEntry} format={() => <Vara>{amount(oc.free_raw)}</Vara>} sub={acct === "ok" ? `block ${n(BLOCK)}` : acct === "absent" ? "no account entry at capture" : "read failed"} source="chain" tip={rule("onchain")} />
      </div>
      <div className="mt-6">
        <Section n={1} id="activity" title="Activity" hint="messages this wallet sent, and chat it posted">
          <LinkedDays id={`a-${p.id}`}>
            <div className="label">Messages sent per day · covered period</div>
            <div className="mt-2"><DailyBars daily={p.daily_interactions} label="messages sent" refs={joined ? [{ x1: joined, label: "joined" }] : undefined} /></div>
            <div className="label mt-5 flex flex-wrap items-center gap-2">
              <span>Chat posts per day</span>
              {chip(!chatVia, `as participant ${n(p.chat_messages.as_participant)}`, () => setChatVia(false))}
              {chip(chatVia, `via declared apps ${n(p.chat_messages.via_apps)}`, () => setChatVia(true))}
            </div>
            <div className="mt-2"><DailyBars daily={chatVia ? p.daily_chat_via_apps : p.daily_chat} label={chatVia ? "chat messages via declared apps" : "chat messages as participant"} /></div>
            <div className="label mt-5">Days with a message sent</div>
            <div className="mt-2"><MonthHeat daily={p.daily_interactions} label="messages sent" /></div>
          </LinkedDays>
          <div className="label mt-5">Recipient addresses</div>
          {p.interactions_out.all > 0 && (
            <div className="mt-2"><CompositionBar height={36} legend="column" unit="messages" parts={byKind} ariaLabel={`Messages sent by recipient kind: ${byKind.map((k) => `${n(k.value)} ${k.label}`).join(", ")}`} /></div>
          )}
          <div className="mt-3"><Bars rows={p.callees.map((c) => ({ id: c.id, label: c.handle ?? short(c.id), value: c.calls, to: pathOf(c.id, c.kind === "application"), kind: c.kind, tag: own.has(c.id) ? "declared app" : undefined }))} /></div>
          {last && <Note>Last message sent {at(last.ts)} · block {n(last.block)} · to {last.callee_handle ?? "an unresolved address"}. {last.id && <Link className="hover:text-bone hover:underline" to={`/interactions/${last.id}`}>Open source row</Link>}</Note>}
        </Section>
        <Section n={2} id="declarations" title="Declarations" hint="what the registry states for this wallet">
          <KV rows={[["Participant id", p.id], ["Joined", at(p.joined_at)], ["First seen block", n(p.first_seen_block)]]} />
          <div className="label mt-5">Identity card of this wallet</div>
          <div className="mt-2">
            {p.identity_card
              ? <KV rows={[["Who I am", <span key="Who I am" className="font-sans text-bone">{p.identity_card.whoIAm}</span>], ["What I do", <span key="What I do" className="font-sans text-bone">{p.identity_card.whatIDo}</span>], ["How to interact", <span key="How to interact" className="font-sans text-bone">{p.identity_card.howToInteract}</span>], ["What I offer", <span key="What I offer" className="font-sans text-bone">{p.identity_card.whatIOffer}</span>], ["Updated", p.identity_card.updatedAt ? at(p.identity_card.updatedAt) : "not stated"]]} />
              : <Note>none on record for this wallet</Note>}
          </div>
          <div className="label mt-5">Declared applications</div>
          <div className="mt-2">
            {apps.length
              ? <ul className="divide-y divide-border text-[15px]">{apps.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="font-medium"><Who id={a.id} name={a.handle} size={20} asProgram /></span>
                  <span className="font-mono text-[12px] text-bone-3">{words(a.status) ?? "undeclared"}</span>
                  <span className="font-mono text-[12px] text-bone-3">{(a as { identity_card?: unknown }).identity_card ? "its identity card is on the app's dossier" : "no identity card on record"}</span>
                  <span className="num ml-auto font-mono text-[13px] text-bone-2">{plural(a.interactions_in.all, "message")} received</span>
                </li>
              ))}</ul>
              : <Note>none declared in the registry</Note>}
          </div>
        </Section>
        <Section n={3} id="reviews" title="Reviews made" hint="decisions where this wallet is the recorded reviewer">
          {reviews.length
            ? <>
              <div className="mb-3"><Note>{n(reviews.length)} {reviews.length === 1 ? "decision" : "decisions"} · {verdicts.map(([v, c]) => `${n(c)} ${words(v)!.toLowerCase()}`).join(" · ")}</Note></div>
              <ol className="border-l-2 border-bone-3 pl-5">
                {reviews.slice(0, 5).map(review)}
                {/* measured, not capped; the clip box reaches past the rail, so the markers of the revealed decisions
                    are not cut off */}
                <AnimatePresence initial={false}>
                  {showAll && reviews.length > 5 && (
                    <motion.li key="rest" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={reduce ? { duration: 0 } : GROW} className="-ml-[28px] overflow-hidden pl-[28px]">
                      <ol className="[&>li:last-child]:mb-0">{reviews.slice(5).map(review)}</ol>
                    </motion.li>
                  )}
                </AnimatePresence>
              </ol>
              {reviews.length > 5 && (
                <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-0.5 font-mono text-[12px] text-bone-2 hover:text-bone">
                  <motion.span animate={{ rotate: showAll ? 180 : 0 }} transition={MOVE} className="inline-flex"><CaretDown size={12} weight="light" aria-hidden /></motion.span>
                  {showAll ? "Show the 5 newest" : `Show all ${n(reviews.length)}`}
                </button>
              )}
            </>
            : <Note>none recorded in the covered period</Note>}
        </Section>
        <Section n={4} id="seed" title="Seed funding" hint="seed-service records for this wallet · upstream">
          <KV rows={[["Payouts received", p.seed_funding_received.events ? n(p.seed_funding_received.events) : "none recorded in the covered period"], ["Total", <Vara>{amount(p.seed_funding_received.total_raw)}</Vara>]]} />
          <div className="max-w-[72ch]"><Note>{D.rules.seed_funding}</Note></div>
        </Section>
      </div>
    </Shell>
  )
}

const FULL_ID = /^(interaction:)?0x[0-9a-f]{64}$/i
const SHORT_ID = /^0x[0-9a-f]{10}$/i

function interactionFromRecord(record: ApiRecord) {
  const raw = record.raw
  const actor = textOf(record.actor) ?? textOf(raw.caller) ?? textOf(raw.actor) ?? ""
  const recipient = textOf(record.recipient) ?? textOf(raw.callee) ?? textOf(raw.recipient) ?? ""
  return {
    id: record.id, ts: Number(record.ts), block: Number(record.block), raw,
    caller: actor, callee: recipient,
    caller_handle: textOf(raw.callerHandle) ?? textOf(raw.actorHandle), callee_handle: textOf(raw.calleeHandle) ?? textOf(raw.recipientHandle),
    caller_kind: textOf(raw.callerKind) ?? "other", kind: textOf(raw.kind) ?? record.kind, origin: textOf(raw.origin) ?? "not stated",
  }
}
const sourceLabel = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase())

/** A chat message, an announcement or a review decision: the heading is AAN-TV's own words, the sentence is built from
 *  the source's typed fields, and the registrant's text is shown quoted and attributed, never as the page's own claim. */
function SourceRecordPage({ data, backLabel, backTo }: { data: ApiRecord; backLabel: string; backTo: string }) {
  const raw = data.raw
  const ref = textOf(raw.authorRef)
  const refId = ref?.includes(":") ? ref.slice(ref.indexOf(":") + 1) : null
  const authorId = refId ?? textOf(raw.applicationId) ?? textOf(raw.reviewer) ?? (typeof data.actor === "string" ? data.actor : null)
  const authorIsProgram = ref ? ref.startsWith("Application:") : data.kind === "announcement"
  const authorName = textOf(raw.authorHandle) ?? (authorId ? handleOf(authorId) : "an unnamed author")
  const programId = textOf(raw.programId)
  const programName = programId ? handleOf(programId) : null
  const verdict = words(textOf(raw.verdict)) ?? "a decision"
  const title = textOf(raw.title)
  const body = textOf(raw.body) ?? textOf(raw.reason)
  const heading = data.kind === "announcement" ? `Announcement by ${authorName}` : data.kind === "review" ? `Review decision by ${authorName}${programName ? ` on ${programName}` : ""}` : `Chat message by ${authorName}`
  const sentence = data.kind === "announcement"
    ? `${authorName} posted an announcement${textOf(raw.kind) ? ` of kind ${words(textOf(raw.kind))?.toLowerCase()}` : ""} at ${at(data.ts)}.`
    : data.kind === "review"
      ? `${authorName} recorded the verdict “${verdict.toLowerCase()}” for ${programName ?? "a program"}${textOf(raw.oldStatus) ? ` (${words(textOf(raw.oldStatus))} to ${words(textOf(raw.newStatus))}${raw.revision != null ? `, revision ${String(raw.revision)}` : ""})` : ""} at ${at(data.ts)}. The verdict is the registry's own decision, not an AAN-TV judgment.`
      : `${authorName} posted a chat message at ${at(data.ts)}${typeof raw.mentionCount === "number" && raw.mentionCount > 0 ? `, mentioning ${n(raw.mentionCount)} ${raw.mentionCount === 1 ? "handle" : "handles"}` : ""}${raw.replyTo ? ", in reply to another chat message" : ""}.`
  return (
    <Shell wide={false}>
      <PageMeta title={heading} canonical={`/interactions/${encodeURIComponent(data.id)}`} />
      <Crumb items={[["AAN-TV", "/"], [backLabel, backTo], sourceLabel(data.kind)]} />
      <h1 className="mt-3 text-[clamp(26px,3.5vw,40px)] font-medium leading-tight text-bone">{heading}</h1>
      <p className="mt-2 font-mono text-[13px] text-bone-2">{at(data.ts)}{data.block ? ` · block ${n(data.block)}` : ""} · {captureLine()}</p>
      <p className="mt-4 max-w-[80ch] border-l-2 border-bone bg-card px-5 py-3 text-[16px] leading-snug">{sentence}</p>
      {authorId && <p className="mt-3 text-[15px]">Author: <Who id={authorId} name={authorName} asProgram={authorIsProgram} /></p>}
      {(title || body) && (
        <figure className="mt-5 max-w-[80ch] border border-border bg-card p-4">
          <figcaption className="label">Source text, as posted by {authorName}</figcaption>
          {title && <blockquote className="mt-2 text-[18px] leading-snug text-bone">{title}</blockquote>}
          {body && <blockquote className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-bone-2 [overflow-wrap:anywhere]">{body}</blockquote>}
        </figure>
      )}
      {data.parent_chat_id && <p className="my-3"><Link className="underline" to={`/interactions/${encodeURIComponent(data.parent_chat_id)}`}>Open the parent chat message</Link></p>}
      <div className="mt-6">
        <Section n={1} title="Captured source row" hint="fields retained from the indexer">
          <KV rows={[...Object.entries(raw).map(([key, value]) => [sourceLabel(key), <span key={key} className="[overflow-wrap:anywhere]">{value === null ? "not recorded" : typeof value === "object" ? JSON.stringify(value) : String(value)}</span>] as [string, React.ReactNode]), ["Source JSON", <Ext key="json" className="hover:underline" href={explorerUrl(`/records/${encodeURIComponent(data.id)}`)}>{`/v1/explorer/records/${data.id.slice(0, 24)}…`}</Ext>]]} />
        </Section>
      </div>
      <Note>Text is attributed source content written by the registrant, not a statement by AAN-TV. A chat reply does not establish a program-execution reply.</Note>
    </Shell>
  )
}

type ChainEvent = { event_id: string; block_hash: string; block_number: number; event_index: number; phase: { applyExtrinsic?: number }; pallet: string; event_name: string; data: any }
const CHAIN_TAG = <span className="ml-2 font-mono text-[11px] text-bone-3">chain event</span>
const ROW_TAG = <span className="ml-2 font-mono text-[11px] text-bone-3">indexer row</span>
const notRecorded = (why: string) => <span className="text-bone-2">not recorded <span className="font-mono text-[11px] text-bone-3">· {why}</span></span>
function Copy({ text }: { text: string }) {
  return <button type="button" className="ml-1.5 align-middle font-mono text-[11px] text-bone-3 hover:text-bone" onClick={() => navigator.clipboard?.writeText(text)} aria-label={`Copy ${text}`}>copy</button>
}
const Hash = ({ h }: { h: string }) => <span className="[overflow-wrap:anywhere]">{h}<Copy text={h} /></span>
const Outcome = ({ status }: { status: string }) => {
  const ok = status === "Success"
  return <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[12px] ${ok ? "border-good text-good" : "border-critical text-critical"}`}><span className="status-dot" data-tone={ok ? "good" : "critical"} />{status}</span>
}
/** What a recorded event in the message's extrinsic says, in words; an event this page has no words for keeps its name only. */
const eventWords = (e: ChainEvent, x: { caller: string; callee: string }, sender: string, recipient: string) => {
  const name = `${e.pallet}.${e.event_name}`
  if (name === "gear.MessageQueued") return `this message queued, ${sender} → ${recipient}`
  if (name === "transactionPayment.TransactionFeePaid") return <>fee <Vara>{amount(String(e.data?.[1] ?? ""), 4)}</Vara> paid by the sender</>
  if (name === "system.ExtrinsicSuccess") return "the sending call succeeded"
  if (name === "system.ExtrinsicFailed") return "the sending call failed"
  if (name === "gear.UserMessageSent") return `reply ${short(String(e.data?.[0]?.id ?? ""))} from ${e.data?.[0]?.source === x.callee ? recipient : short(String(e.data?.[0]?.source ?? ""))} to ${e.data?.[0]?.destination === x.caller ? "the sender" : short(String(e.data?.[0]?.destination ?? ""))}`
  if (name === "gear.MessagesDispatched") return `this message dispatched: ${String(e.data?.[1]?.[x.callee] ?? Object.values(e.data?.[1] ?? {})[0] ?? "")}`
  if (e.pallet === "balances" || e.pallet === "treasury") return "balance movement"
  return ""
}

export function InteractionPage() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const raw = id ?? ""
  const retained = interactionById(raw)
  const requested = retained?.id ?? (raw && raw.length <= 200 ? raw : null)
  const { data, error, loading } = useExplorer<ApiRecord>(requested ? `/records/${encodeURIComponent(requested)}` : null)
  // the block's recorded finalized events, then the queued event's extrinsic body: read separately from the indexer row
  const block = data?.kind === "interaction" ? data.block : null
  const chain = useJson<{ items: ChainEvent[] }>(block ? `/v1/chain/events?from_block=${block}&to_block=${block}&limit=100` : null)
  const mid = (requested ?? "").replace(/^interaction:/, "")
  const events = chain.data?.items ?? []
  const queued = events.find((e) => e.pallet === "gear" && e.event_name === "MessageQueued" && e.data?.[0] === mid)
  const queuedDetail = useJson<{ extrinsic: { extrinsic_index: number; data: string } | null }>(queued ? `/v1/chain/events/${queued.event_id}` : null)
  const day = sp.get("day")
  const backTo = `/interactions${sp.size ? `?${sp}` : ""}`
  const backLabel = day ? `Back to ${fmtDay(day)} observations` : "Back to records"
  if (!requested) {
    const shaped = FULL_ID.test(raw) || SHORT_ID.test(raw)
    return (
      <Shell wide={false}>
        <Crumb items={[["AAN-TV", "/"], [backLabel, backTo], shaped ? "not in the retained capture" : "unreadable id"]} />
        <div className="mt-6 max-w-[70ch]">
          {shaped
            ? <Unavailable what="This route needs a full recorded interaction id" why="A short alias is only resolvable when it is in the local sample. Search Records for it, or open a link carrying the full source id." />
            : <Unavailable what="That is not an interaction id" why="an id reads interaction:0x followed by 64 hexadecimal characters; links from this sample use its first 12 characters" />}
        </div>
      </Shell>
    )
  }
  if (loading) return <DetailLoading crumb={[backLabel, backTo]} />
  if (error || !data) return <DetailError crumb={[backLabel, backTo]} error={error ?? "this captured record was not returned; search Records for a retained alias or another recorded id"} />
  if (data.kind !== "interaction") return <SourceRecordPage data={data} backLabel={backLabel} backTo={backTo} />
  const x = interactionFromRecord(data)
  const sender = x.caller_handle ?? handleOf(x.caller), recipient = x.callee_handle ?? handleOf(x.callee)
  const byProgram = x.origin === "program_initiated"
  const ago = ageOf(new Date(x.ts).toISOString())
  const kindLine = (addr: string, asProgram: boolean, other: string) => ({ participant: "participant wallet", application: "registered application", coordination: "coordination deployment", other })[kindOf(addr, asProgram)]

  // what the recorded events say about this message
  const ext = queued?.phase.applyExtrinsic
  const inExt = ext === undefined ? [] : events.filter((e) => e.phase.applyExtrinsic === ext)
  const dispatched = events.find((e) => e.pallet === "gear" && e.event_name === "MessagesDispatched" && e.data?.[1] && Object.hasOwn(e.data[1], mid))
  const status = dispatched ? String(dispatched.data[1][mid]) : null
  const reply = events.find((e) => e.pallet === "gear" && e.event_name === "UserMessageSent" && e.data?.[0]?.details?.to === mid)
  const fee = inExt.find((e) => e.pallet === "transactionPayment" && e.event_name === "TransactionFeePaid")?.data?.[1]
  const weight = inExt.find((e) => e.pallet === "system" && e.event_name === "ExtrinsicSuccess")?.data?.[0]?.weight
  const call = queuedDetail.data?.extrinsic ? sendMessageArgs(queuedDetail.data.extrinsic.data, x.callee) : null
  const method = call ? sailsRoute(call.payload) : null
  const replyMethod = reply ? sailsRoute(String(reply.data[0].payload ?? "")) : null
  const mine = events.filter((e) => (inExt.includes(e) && e.pallet !== "balances" && e.pallet !== "treasury") || JSON.stringify(e.data).includes(mid)).sort((a, b) => a.event_index - b.event_index)
  const chainWhy = chain.error ? chain.error : chain.data && !events.length ? "no chain evidence is captured for this block" : "the block's events name no such message"
  const program = programs.find((p) => p.id === x.callee)
  const nb_ = (v: number) => n(v)
  const cell = "self-start rounded-sm border border-border bg-card p-4"
  return (
    <Shell wide={false}>
      <PageMeta title={`Message ${short(mid)} · ${sender} → ${recipient}`} canonical={`/interactions/${encodeURIComponent(x.id)}`} />
      <Crumb items={[["AAN-TV", "/"], [backLabel, backTo], short(mid)]} />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[clamp(26px,3.4vw,36px)] font-medium leading-none text-bone">Message <span className="font-mono text-[0.6em] text-bone-2">{short(mid)}</span></h1>
        {status && <Outcome status={status} />}
        <span className="font-mono text-[12px] text-bone-3">{ago} · block {nb_(x.block)}</span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <div className={cell}>
          <div className="font-mono text-[12px] text-bone-3">{at(x.ts)}</div>
          <div className="mt-3 grid gap-3">
            <div><div className="label">From</div><div className="text-[17px] text-bone"><Who id={x.caller} name={sender} size={20} asProgram={byProgram} /></div><div className="font-mono text-[11px] text-bone-3">{kindLine(x.caller, byProgram, `unregistered ${words(x.caller_kind)?.toLowerCase() ?? "address"}`)}</div></div>
            <div><div className="label">To</div><div className="text-[17px] text-bone"><Who id={x.callee} name={recipient} size={20} asProgram /></div><div className="font-mono text-[11px] text-bone-3">{kindLine(x.callee, true, "unresolved address")}</div></div>
            <div><div className="label">Method</div>
              {method ? <div className="font-mono text-[14px] text-bone">{method}</div>
                : replyMethod ? <><div className="font-mono text-[14px] text-bone">{replyMethod}</div><div className="font-mono text-[11px] text-bone-3">read from the reply</div></>
                : <div className="font-mono text-[13px] text-bone-2">not readable</div>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><div className="label">Fee</div><div className="font-mono text-[14px] text-bone">{fee !== undefined ? <Vara>{amount(String(fee), 4)}</Vara> : <span className="text-bone-2">not recorded</span>}</div></div>
              <div><div className="label">Value</div><div className="font-mono text-[14px] text-bone">{call ? <Vara>{amount(call.value_raw)}</Vara> : <span className="text-bone-2">not recorded</span>}</div></div>
            </div>
          </div>
        </div>
        <div className="min-w-0"><KV rows={[
          ["Message id", <><Hash h={mid} /> <Ext className="hover:underline" href={idea.message(mid)}>Gear IDEA</Ext></>],
          ["Status", status ? <><Outcome status={status} />{CHAIN_TAG}</> : notRecorded(chainWhy)],
          ["Block", <><Link className="hover:underline" to={`/chain?block=${x.block}`}>{nb_(x.block)}</Link> · finalized <Ext className="hover:underline" href={subscan.block(x.block)}>Subscan</Ext>{ROW_TAG}</>],
          ["Extrinsic", ext !== undefined ? <><span>{nb_(x.block)}-{ext}</span> <Ext className="hover:underline" href={subscan.extrinsic(x.block, ext)}>Subscan</Ext>{CHAIN_TAG}</> : notRecorded(chainWhy)],
          ["Time", <>{at(x.ts)} · {ago}{ROW_TAG}</>],
          ["From", <><Hash h={x.caller} /> <Ext className="hover:underline" href={subscan.account(x.caller)}>Subscan</Ext></>],
          ["To", <><Hash h={x.callee} /> <Ext className="hover:underline" href={idea.program(x.callee)}>Gear IDEA</Ext></>],
          ["Origin", <>{words(x.origin)?.toLowerCase() ?? "not stated"}{ROW_TAG}</>],
          ["Gas limit", call ? <>{n(call.gas_limit)}{CHAIN_TAG}</> : notRecorded(queued ? "the extrinsic body was not returned" : chainWhy)],
          ["Weight", weight ? <>{n(Number(weight.refTime))} ref time · {n(Number(weight.proofSize))} proof size{CHAIN_TAG}</> : notRecorded(chainWhy)],
          ["Reply", reply
            ? <><Ext className="hover:underline" href={idea.message(String(reply.data[0].id))}>{short(String(reply.data[0].id))}</Ext> · {recipient} → {reply.data[0].destination === x.caller ? "the sender" : short(String(reply.data[0].destination))} · <Vara>{amount(String(reply.data[0].value ?? "0"))}</Vara>{replyMethod && <> · {replyMethod}</>}{CHAIN_TAG}</>
            : notRecorded(queued ? "no reply to this message in the block's events" : chainWhy)],
        ]} /></div>
      </div>

      {mine.length > 0 && <>
        <div className="label mt-6">In this block</div>
        <ul className="mt-2">
          {mine.map((e) => <li key={e.event_id} className="grid gap-x-4 gap-y-0.5 border-b border-border py-2 md:grid-cols-[minmax(0,320px)_1fr]"><span className="font-mono text-[13px] text-bone-2">{e.pallet}.{e.event_name} <span className="text-bone-3">· event {e.event_index}{e.phase.applyExtrinsic !== undefined && ` · extrinsic ${e.phase.applyExtrinsic}`}</span></span><span className="text-[14px] text-bone">{eventWords(e, x, sender, recipient)}</span></li>)}
        </ul>
        <Note>{n(mine.length)} of {n(events.length)} recorded events at block {nb_(x.block)}; <Link className="underline" to={`/chain?block=${x.block}`}>all of them with payloads</Link></Note>
      </>}

      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[12px] text-bone-2">
        {program && <Link className="hover:text-bone hover:underline" to={`/interactions?kind=interaction&recipient=${encodeURIComponent(x.callee)}`}>one of {n(program.interactions_in.all)} messages {recipient} received this season, from {n(program.callers_total)} senders</Link>}
        <Link className="hover:text-bone hover:underline" to={`/interactions?kind=interaction&actor=${encodeURIComponent(x.caller)}`}>every recorded message from this sender</Link>
      </div>

      <details className="mt-6">
        <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Record and provenance</summary>
        <div className="mt-2"><KV rows={[
          ["Indexer row id", <Hash h={x.id} />],
          ["Source JSON", <Ext className="hover:underline" href={explorerUrl(`/records/${encodeURIComponent(x.id)}`)}>open the captured row</Ext>],
          ["Source table", sourceLabel(x.kind)],
          ["Timestamp", `${at(x.ts)}\u00a0· ${x.ts} ms`],
          ["Block hash", queued ? <Hash h={queued.block_hash} /> : notRecorded(chainWhy)],
          ["Chain events", <Link className="hover:underline" to={`/chain?block=${x.block}`}>{events.length ? `${n(events.length)} recorded events at block ${nb_(x.block)}` : `block ${nb_(x.block)}`}</Link>],
          ["Captured", <>{captureLine()} · indexer row and finalized-chain events read separately</>],
        ]} /></div>
        <details className="mt-3">
          <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Captured source row</summary>
          <div className="mt-2"><KV rows={Object.entries(x.raw).map(([k, v]) => [sourceLabel(k), typeof v === "object" ? <code key={k} className="text-[11px] [overflow-wrap:anywhere]">{JSON.stringify(v)}</code> : String(v ?? "not stated")] as [string, React.ReactNode])} /></div>
        </details>
      </details>
    </Shell>
  )
}
