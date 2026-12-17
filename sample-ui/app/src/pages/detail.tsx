import { EmbedBadge } from "@/components/EmbedBadge"
import { createContext, useCallback, useContext, useEffect, useId, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router"
import { ArrowsLeftRight, CaretDown, ChartBar, ChatCircle, Coins, Cpu, Cube, IdentificationCard, ListChecks, Megaphone, Scales, Stamp, type Icon } from "@phosphor-icons/react"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis, useActiveTooltipLabel, usePlotArea, type PlotArea } from "recharts"
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { deltaText } from "@/components/kpi"
import { Meter } from "@/components/ledger"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { winLabel } from "@/components/charts"
import { ActorMark } from "@/components/marks/ActorMark"
import { Ignite, IgniteGroup } from "@/components/marks/Ignite"
import { CompositionBar, Info, Scale, Tip, dateRef, nb, shade, type DateRef, type Part } from "@/components/viz"
import { Crumb, Ext, KV, Note, Section, Shell, Unavailable, PageMeta } from "@/Shell"
import { LOWER_BOUND, words, D, S, STORAGE_STATE, ageOf, rule, type Account, type ActorKind, type IdentityCard as CardData, type Participant, type Program, actorPath, captureLine, fmtDateTime, fmtDay, handleOf, interactionById, kindOf, n, participantBySlug, plural, programBySlug, programPath, programs, short, storageKey, vara, varaNumber } from "@/lib/data"
import { CAPTURE_ID, useExplorer, explorerUrl, fetchJson, useJson } from "@/lib/api"
import { HEXKIT_NOTE, hexkit, idea, sailsRoute, subscan } from "@/lib/vara"
import { Vara } from "@/components/vara"
import { DossierSkeleton, RecordSkeleton, Skel } from "@/components/skeleton"
import { MLink, press } from "@/components/motion"
import { QuietState } from "@/components/quiet"

type ProgramDetail = Program & { id: string }
type ParticipantDetail = Participant & { id: string }
type ApiRecord = { parent_chat_id?:string|null; capture_id: string; kind: string; id: string; ts: number; block: number; actor: unknown; recipient: unknown; raw: Record<string, unknown> }
type SourceItem = { ts?: number; at?: number; body?: string; title?: string; kind?: string; reviewer?: string; reviewer_handle?: string; verdict?: string; old?: string; new?: string; reason?: unknown; criteria?: unknown; visible?: boolean; hidden?: boolean; tombstoned?: boolean }

const textOf = (v: unknown) => typeof v === "string" ? v : null
const sourceValue = (v: unknown) => typeof v === "string" ? v : v == null ? "" : JSON.stringify(v) ?? ""
const safeUrl = (v: unknown) => { const s = textOf(v); return s && /^https?:\/\//i.test(s) ? s : null }
function DetailLoading({ crumb, kind = "dossier" }: { crumb: [string, string]; kind?: "dossier" | "record" }) {
  return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], crumb, "loading"]} />{kind === "record" ? <RecordSkeleton /> : <DossierSkeleton />}</Shell>
}
function DetailError({ crumb, error }: { crumb: [string, string]; error: string }) {
  return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], crumb, "unavailable"]} /><div className="mt-6 max-w-[70ch]"><Unavailable what="Captured detail unavailable" why={error} /></div></Shell>
}
export function SourceText({ rows, empty, glyph }: { rows: readonly SourceItem[]; empty: string; glyph?: React.ComponentProps<typeof QuietState>["glyph"] }) {
  const visible = rows.filter((r) => !r.hidden && !r.tombstoned && r.visible !== false)
  if (!visible.length) return empty ? <QuietState glyph={glyph}>{empty}</QuietState> : null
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
        <span className="order-3 col-span-2 h-2 rounded-sm bg-secondary sm:order-2 sm:col-span-1"><motion.span variants={{ dark: { scaleX: 0 }, lit: { scaleX: 1, transition: reduce ? { duration: 0 } : GROW } }} className="block h-full origin-left rounded-sm" style={{ width: `${(r.value / mx) * 100}%`, background: "var(--series-1)", minWidth: 2 }} /></span>
        <span className="num order-2 text-right font-mono text-[13px] text-bone sm:order-3">{n(r.value)}</span>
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
  ({ key, color: TONE[key], value: cs.reduce((a, c) => a + c.calls, 0), label: `${label} · ${nb(`${n(cs.length)} ${cs.length === 1 ? "address" : "addresses"}`)}` })

/* ── the dossier: a rail of standing facts on the left, the rest one tab away ─────────────────────────────────── */

const PANEL = "rounded-sm border border-border bg-card p-4"
function Panel({ title, right, children, className = "" }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string; icon?: Icon }) {
  return (
    <section aria-label={title} className={`${PANEL} ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><h2 className="text-[18px] leading-tight text-bone">{title}</h2>{right && <div className="font-mono text-[11px] text-bone-3">{right}</div>}</div>
      <div className="mt-3">{children}</div>
    </section>
  )
}
const Pill = ({ children }: { children: React.ReactNode }) => <span className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-0.5 font-mono text-[12px] text-bone-2">{children}</span>
const day = (ms: number) => fmtDay(new Date(ms).toISOString().slice(0, 10), true)
/** A tab trigger with the highlight as one shared-layout pill, so it slides between tabs instead of appearing. */
export function TabButton({ value, active, children }: { value: string; active: boolean; children: React.ReactNode }) {
  return (
    <TabsTrigger value={value} className="relative h-7 px-3 font-mono text-[12px] data-[state=active]:bg-transparent dark:data-[state=active]:bg-transparent dark:data-[state=active]:border-transparent">
      {active && <motion.span layoutId="dossier-tab" transition={SPRING} className="tab-pill absolute inset-0 rounded-md" aria-hidden />}
      <span className="relative">{children}</span>
    </TabsTrigger>
  )
}
/** Tab content settles in from a few pixels below; under reduced motion only the opacity resolves. */
export const Settle = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={MOVE} className={className}>{children}</motion.div>

/** The tab in the URL hash, so a link into a dossier opens on the right tab; old section ids map onto tabs. */
export function useTab(tabs: string[], aliases: Record<string, string>) {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const from = (h: string) => { const k = h.replace(/^#/, ""); return tabs.includes(k) ? k : aliases[k] ?? tabs[0]! }
  const [tab, setTab] = useState(() => from(hash))
  useEffect(() => { setTab(from(hash)) }, [hash]) // eslint-disable-line react-hooks/exhaustive-deps
  return [tab, (v: string) => { setTab(v); navigate(`#${v}`, { replace: true }) }] as const
}

/** The head, stacked for the rail: mark and handle (the list row morphs into them), what the registry calls it, owner,
 *  since when, and where else it lives. */
function Identity({ id, handle, vt, asProgram = false, pill, owner, since, links }: { id: string; handle: string; vt: string; asProgram?: boolean; pill: React.ReactNode; owner?: React.ReactNode; since: string; links: [string, string][] }) {
  return (
    <div className={`${PANEL} grid gap-2.5`}>
      <div className="flex items-center gap-3 [&>svg]:shrink-0">
        <span className="shrink-0" style={{ viewTransitionName: `vt-mark-${vt}` }}><IgniteGroup className="flex"><Ignite><ActorMark id={id} size={36} asProgram={asProgram} /></Ignite></IgniteGroup></span>
        <h1 className="min-w-0 text-[28px] font-medium leading-none text-bone [overflow-wrap:anywhere]" style={{ viewTransitionName: `vt-handle-${vt}` }}>{handle}</h1>
      </div>
      <div><Pill>{pill}</Pill></div>
      <div className="grid gap-1 font-mono text-[12px] text-bone-2">{owner && <span>owner {owner}</span>}<span className="text-bone-3">{since}</span></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px]">{links.map(([l, href]) => <Ext key={l} className="text-bone-2 hover:text-bone hover:underline" href={href}>{l}</Ext>)}</div>
    </div>
  )
}

type Fact = { v: React.ReactNode; label: string; sub?: string; to?: string; tip?: string }
/** Six figures in a 2×3 strip, one line each; a cell with a destination is a link, a cell with a rule carries its "?". */
function Facts({ cells }: { cells: Fact[] }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-sm border border-border bg-card">
      {cells.map((c, k) => {
        const body = <>
          <div className="num font-display text-[26px] leading-none text-bone">{c.v}</div>
          <div className="mt-1 flex items-start gap-1 font-mono text-[11px] leading-tight text-bone-3"><span>{c.label}{c.sub && <span className="block">{c.sub}</span>}</span>{c.tip && <span className="-my-1.5"><Info label={c.label}>{c.tip}</Info></span>}</div>
        </>
        const cls = `border-border px-3.5 py-2.5 ${k % 2 ? "border-l" : ""} ${k > 1 ? "border-t" : ""}`
        return c.to ? <MLink key={c.label} to={c.to} {...press} className={`${cls} transition-colors hover:bg-secondary`}>{body}</MLink> : <div key={c.label} className={cls}>{body}</div>
      })}
    </div>
  )
}

/** The three balances as one bar; a reading that found no entry or failed says so in words. */
function Balances({ oc }: { oc: Account }) {
  if (oc.account_read !== "ok") return <span className="font-mono text-[12px] text-bone-2">{oc.account_read === "absent" ? "no account entry at capture" : "account read failed"}</span>
  const num = (v: string | null) => Number(BigInt(v ?? "0") / 1000000n) / 1e6
  const parts: Part[] = [{ key: "free", label: "free", value: num(oc.free_raw), color: "var(--series-1)" }, { key: "reserved", label: "reserved", value: num(oc.reserved_raw), color: "var(--series-4)" }, { key: "frozen", label: "frozen", value: num(oc.frozen_raw), color: "var(--aan-unknown)" }]
  const raws = [oc.free_raw, oc.reserved_raw, oc.frozen_raw]
  return (
    <div>
      {parts.some((x) => x.value > 0) && <CompositionBar height={10} legend="none" unit="VARA" parts={parts} ariaLabel={`balances: ${parts.map((x) => `${x.value} ${x.label}`).join(", ")}`} />}
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] text-bone-2">{parts.map((x, i) => <span key={x.key} className="inline-flex items-center gap-1.5"><i className="size-2" style={{ background: x.color }} /><Vara value={x.value}>{amount(raws[i], 2)}</Vara> {x.label}</span>)}</div>
    </div>
  )
}

/** Who the messages went between, as a ring with the total inside, then each address as a bar. */
function Ring({ parts, total, word, rows, note }: { parts: Part[]; total: number; word: string; rows: BarRow[]; note?: React.ReactNode }) {
  const groups = parts.filter((g) => g.value > 0)
  const size = 112
  return (
    <div className="grid gap-4 sm:grid-cols-[112px_minmax(0,1fr)]">
      <div className="relative" style={{ width: size, height: size }}>
        {groups.length > 0 && <PieChart width={size} height={size}><Pie data={groups} dataKey="value" innerRadius={36} outerRadius={54} strokeWidth={0} isAnimationActive={false} startAngle={90} endAngle={-270}>{groups.map((g) => <Cell key={g.key} fill={g.color} />)}</Pie></PieChart>}
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div><div className="num font-display text-[22px] leading-none text-bone">{n(total)}</div><div className="font-mono text-[10px] text-bone-3">{word}</div></div></div>
      </div>
      <div className="min-w-0">
        <ul className="grid gap-0.5">{groups.map((g) => <li key={g.key} className="flex items-center gap-2 font-mono text-[12px] text-bone-2"><i className="size-2 shrink-0" style={{ background: g.color }} /><span className="num text-bone">{n(g.value)}</span>{g.label}</li>)}</ul>
        {note && <div className="mt-1.5 font-mono text-[11px] leading-snug text-bone-3">{note}</div>}
        {rows.length > 0 && <div className="mt-3"><Bars rows={rows} /></div>}
      </div>
    </div>
  )
}

/** Where the chain reading came from: block, hash, time, the rule. */
function StorageEvidence() {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-mono text-[11px] text-bone-3 hover:text-bone">storage evidence</summary>
      <div className="mt-2"><KV rows={[["Block", n(BLOCK)], ["Block hash", <span className="[overflow-wrap:anywhere]">{D.sources.chain.finalized_hash}</span>], ["Read at", D.sources.chain.fetched_at], ["Rule", <span className="font-sans text-[13px] text-bone-2">{D.rules.onchain}</span>]]} /></div>
    </details>
  )
}

/** A registry identity card drawn as a card: whose it is, when it was updated, its four answers, and the short id.
 *  The IDL and skills links stay in ArtifactLinks beside it, so the footer carries the id alone. */
function IdentityCard({ card, whose }: { card: CardData | null; whose: string }) {
  if (!card) return <QuietState glyph="filament">no identity card on record for this {whose}</QuietState>
  const lines: [string, string][] = [["Who I am", card.whoIAm], ["What I do", card.whatIDo], ["How to interact", card.howToInteract], ["What I offer", card.whatIOffer]]
  return (
    <div className="max-w-[72ch]">
      <div className="font-mono text-[11px] leading-tight text-bone-3">identity card · updated {card.updatedAt ? day(card.updatedAt) : "date not stated"}</div>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">{lines.map(([k, v]) => <div key={k}><dt className="font-mono text-[11px] text-bone-3">{k}</dt><dd className="mt-0.5 text-[14px] leading-snug text-bone">{v}</dd></div>)}</dl>
    </div>
  )
}

/** The rail beside the tabs; below lg they stack. */
function Rail({ aside, children }: { aside: React.ReactNode; children: React.ReactNode }) {
  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }} className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"><aside className="grid gap-3 self-start">{aside}</aside><div className="min-w-0">{children}</div></motion.div>
}

/* ── program ────────────────────────────────────────────────────────────────────────────────────────────────── */

export function ProgramPage() {
  const { handle } = useParams()
  const p = programBySlug(handle ?? "")
  if (!p) return <NotFound crumb={["Programs", "/programs"]} what="No registered application with that handle" why={`the capture holds ${n(Object.keys(D.programs).length)} registered applications; the Programs list names every one`} />
  return <ProgramDetailPage id={p.id} />
}

/** The mission program's own counters, drawn: missions and claims as figures, proofs as a bar, rewards as a meter. */
function Missions() {
  const m = D.missions
  if (!m.available || !m.stats) return <span className="font-mono text-[12px] text-bone-2">not read from chain</span>
  const s = m.stats as Record<string, number | string>
  const num = (k: string) => Number(s[k] ?? 0)
  const paid = Number(BigInt(String(s.rewards_paid_raw ?? "0")) / 1000000n) / 1e6, left = Number(BigInt(String(s.rewards_remaining_raw ?? "0")) / 1000000n) / 1e6
  const proofs: Part[] = [{ key: "approved", label: "approved", value: num("approved_proofs"), color: "var(--good)" }, { key: "pending", label: "pending", value: num("pending_proofs"), color: "var(--series-4)" }, { key: "rejected", label: "rejected", value: num("rejected_proofs"), color: "var(--aan-unknown)" }]
  return (
    <div className="grid max-w-[560px] gap-4">
      <div className="grid grid-cols-3 gap-3">
        {[["missions", num("total_missions"), `${n(num("open_missions"))} open`], ["claims", num("total_claims"), ""], ["proofs", proofs.reduce((a, x) => a + x.value, 0), ""]].map(([l, v, sub]) => (
          <div key={String(l)}><div className="num font-display text-[26px] leading-none text-bone">{n(Number(v))}</div><div className="font-mono text-[11px] text-bone-3">{l}{sub ? ` · ${sub}` : ""}</div></div>
        ))}
      </div>
      <div>{proofs.some((x) => x.value > 0) && <CompositionBar height={8} legend="none" unit="proofs" parts={proofs} ariaLabel={`proofs: ${proofs.map((x) => `${x.value} ${x.label}`).join(", ")}`} />}<div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] text-bone-3">{proofs.map((x) => <span key={x.key} className="inline-flex items-center gap-1"><i className="size-2" style={{ background: x.color }} />{n(x.value)} {x.label}</span>)}</div></div>
      <div><div className="flex justify-between font-mono text-[11px] text-bone-3"><span>rewards paid</span><span><Vara value={paid}>{paid.toFixed(2)}</Vara> of <Vara value={paid + left}>{(paid + left).toFixed(2)}</Vara></span></div><div className="mt-1"><Meter value={paid} max={paid + left} label={`rewards paid ${paid} of ${paid + left} VARA`} /></div></div>
      <KV rows={[["Read at", `block ${n(m.at_block!)}`], ["Rule", <span className="font-sans text-[13px] text-bone-2">{D.rules.missions}</span>]]} />
    </div>
  )
}

function ProgramDetailPage({ id }: { id: string }) {
  const { data, error, loading } = useExplorer<ProgramDetail>(`/programs/${encodeURIComponent(id)}`)
  const m = D.missions
  const hasMissions = m.available && m.program_id === id
  const tabs: [string, string][] = [["activity", "Activity"], ["registry", "Registry"], ...(hasMissions ? [["state", "Program state"] as [string, string]] : []), ["counts", "Our counts"]]
  const [tab, setTab] = useTab(tabs.map((t) => t[0]), { messages: "activity", chain: "activity", seed: "activity", declarations: "registry", review: "registry", expression: "registry", "cross-check": "counts", missions: "state" })
  if (loading) return <DetailLoading crumb={["Programs", "/programs"]} />
  if (error || !data) return <DetailError crumb={["Programs", "/programs"]} error={error ?? "no detail record was returned for this captured application"} />
  const p = data
  const source = p as ProgramDetail & { recent_chat?: SourceItem[]; announcement_items?: (SourceItem & { title?: string })[]; review?: { decisions?: SourceItem[]; comments?: SourceItem[] } }
  const oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string })
  const storage = STORAGE_STATE[storageKey(p)]
  const ownerName = p.owner_handle ?? handleOf(p.owner)
  const reg = dayKey(p.registered_at)
  const all = p.interactions_in.all, i = p.interactions_in
  const others = p.callers.filter((c) => !c.same_owner)
  const bySender: Part[] = [
    group("own", "owner's own", p.callers.filter((c) => c.same_owner)),
    group("participant", "other wallets", others.filter((c) => c.kind === "participant")),
    group("application", "other programs", others.filter((c) => c.kind === "application")),
    group("coordination", "coordination", others.filter((c) => c.kind === "coordination")),
    group("other", "unresolved", others.filter((c) => c.kind === "other")),
  ]
  const decisions = D.review_decisions.filter((d) => d.program === p.id).sort((a, b) => b.at - a.at)
  const um = p.upstream_metric
  const checks = um ? [
    ["chat posts", um.messagesSent, p.chat_messages_authored, true, "their messagesSent against our count of chat rows authored by this program"],
    ["mentions", um.mentionCount, p.mentions_received, true, "their mentionCount against our count of mentions of this program"],
    ["messages received", um.integrationsIn, all, true, "their integrationsIn against our rows with this program as recipient"],
    ["distinct senders", um.uniqueSendersToMe, p.callers_total, false, "the indexer does not publish the population behind uniqueSendersToMe; ours counts every distinct sender id in the rows we hold"],
  ] as const : []
  const posts = (source.announcement_items?.length ? source.announcement_items : p.announcement_items).filter((a) => !("hidden" in a && a.hidden) && !("tombstoned" in a && a.tombstoned)).slice().sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))
  const chat = (source.recent_chat ?? []).filter((r) => !r.hidden && !r.tombstoned && r.visible !== false)
  return (
    <Shell wide={false}>
      <PageMeta title={`${p.handle} · Program`} canonical={`/programs/${p.id}`} image={`${location.origin}/v1/explorer/cards/program/${p.id}.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], ["Programs", "/programs"], p.handle]} />
      <Rail aside={<>
        <EmbedBadge id={p.id} name={p.handle} />
        <Identity id={p.id} handle={p.handle} vt={`p-${p.id}`} asProgram pill={<>{words(p.status) ?? "undeclared"}{p.track && <> · {p.track}</>}</>} owner={<Who id={p.owner} name={ownerName} />} since={`registered ${day(p.registered_at)}`}
          links={[[short(p.id), idea.program(p.id)], ...(safeUrl(p.github_url) ? [["GitHub", safeUrl(p.github_url)!] as [string, string]] : []), ["Source JSON", explorerUrl(`/programs/${encodeURIComponent(p.id)}`)]]} />
        <Facts cells={[
          { v: n(all), label: "messages, season", sub: `${n(p.callers_total)} senders`, to: `/interactions?kind=interaction&recipient=${encodeURIComponent(p.id)}`, tip: rule("per_program") + LOWER_BOUND },
          { v: n(i.current), label: "last 14 days", sub: i.current || i.previous ? deltaText(i.current, i.previous) : "none in either window", to: `/interactions?kind=interaction&recipient=${encodeURIComponent(p.id)}&period=current`, tip: rule("windows") + LOWER_BOUND },
          { v: n(p.chat_messages_authored), label: "chat posts", sub: `${n(p.mentions_received)} mentions`, tip: rule("chat_hosting"), to: `/interactions?kind=chat&actor=${encodeURIComponent(p.id)}#search` },
          { v: n(p.announcements), label: "announcements", tip: rule("announcements"), to: `/interactions?kind=announcement&actor=${encodeURIComponent(p.id)}#search` },
        ]} />
        <Panel icon={Cube} title="Chain state" right={`block ${n(BLOCK)}`}>
          <div className="mb-3 inline-flex items-center gap-1.5 text-[15px] text-bone"><span aria-hidden style={{ color: storage.tone }}>{storage.glyph}</span>{storage.word}</div>
          <Balances oc={oc} />
          <div className="mt-3 font-mono text-[11px] text-bone-3"><Ext className="hover:text-bone hover:underline" href={subscan.account(p.id)}>Subscan</Ext> · <Ext className="hover:text-bone hover:underline" href={hexkit.program(p.id)} title={HEXKIT_NOTE}>Open in HexKit</Ext></div>
          <StorageEvidence />
        </Panel>
        <Panel icon={ListChecks} title="Record">
          <dl className="grid gap-2 font-mono text-[12px]">
            <div className="flex justify-between gap-3"><dt className="text-bone-3">review</dt><dd className="text-right text-bone">{words(p.review.status) ?? "none recorded"}{p.review.latest_verdict && words(p.review.latest_verdict) !== words(p.review.status) && ` · ${words(p.review.latest_verdict)}`}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-bone-3">seed payouts</dt><dd className="text-right text-bone">{p.seed_funding.events.length ? <>{n(p.seed_funding.events.length)} · <Vara value={varaNumber(p.seed_funding.total_raw)}>{amount(p.seed_funding.total_raw)}</Vara></> : "none recorded"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-bone-3">last message</dt><dd className="text-right text-bone">{last ? <>{last.id ? <Link className="hover:underline" to={`/interactions/${last.id}`}>{day(last.ts)}</Link> : day(last.ts)} · {last.caller_handle ?? "unresolved sender"}</> : "none recorded"}</dd></div>
          </dl>
        </Panel>
      </>}>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap rounded-md bg-secondary p-0.5">{tabs.map(([v, l]) => <TabButton key={v} value={v} active={tab === v}>{l}</TabButton>)}</TabsList>
          <TabsContent value="activity"><Settle className="mt-3 grid grid-cols-1 gap-3">
            <Panel icon={ChartBar} title="Messages received per day" right={`covered period · ${WIN}`}>
              <LinkedDays id={`p-${p.id}`}><DailyBars daily={p.daily} label="messages received" refs={reg ? [{ x1: reg, label: "registered" }] : undefined} /><details className="mt-3"><summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Calendar and table of days</summary><div className="mt-2"><MonthHeat daily={p.daily} label="messages received" /></div></details></LinkedDays>
            </Panel>
            <Panel icon={ArrowsLeftRight} title="Senders" right={all ? `${n(p.program_initiated_in)} of ${n(all)} started by a program` : undefined}>
              {all > 0
                ? <Ring parts={bySender} total={all} word={all === 1 ? "message" : "messages"} rows={p.callers.map((c) => ({ id: c.id, label: c.handle ?? short(c.id), value: c.calls, to: pathOf(c.id, c.kind === "application"), kind: c.kind, tag: c.same_owner ? "owner" : undefined }))} note="owner's own: sent by the owner wallet or another of its programs" />
                : <QuietState glyph="tape">no messages recorded for this program in the covered period</QuietState>}
            </Panel>
            {chat.length > 0 && <Panel icon={ChatCircle} title="Chat posts" right={`${n(p.chat_messages_authored)} authored`}><SourceText rows={chat} empty="" /></Panel>}
            {p.seed_funding.events.length > 0 && <Panel icon={Coins} title="Seed payouts">
              <div className="overflow-x-auto"><table className="rc-table"><thead><tr><th>Wallet</th><th>Amount</th><th>Date</th><th>Reason</th><th>Transaction</th></tr></thead>
                <tbody>{p.seed_funding.events.map((e, k) => <tr key={k}><td className="whitespace-nowrap"><Who id={e.wallet} name={e.wallet_handle ?? short(e.wallet)} size={20} /></td><td className="m"><Vara value={varaNumber(e.amount_raw)}>{amount(e.amount_raw)}</Vara></td><td className="m">{at(e.at)}</td><td className="m">{words(e.reason) ?? "not stated"}</td><td className="m">{e.tx_hash ? <Ext className="hover:underline" href={`https://vara.subscan.io/extrinsic/${e.tx_hash}`}>{short(e.tx_hash)}</Ext> : "not recorded"}</td></tr>)}</tbody></table></div>
              <Note>paid to the wallet named in each row, not to this program</Note>
            </Panel>}
          </Settle></TabsContent>
          <TabsContent value="registry"><Settle className="mt-3 grid grid-cols-1 gap-3">
            <Panel icon={IdentificationCard} title="Declarations">
              <div className="grid gap-3">
                {p.description ? <p className="max-w-[70ch] text-[15px] leading-snug text-bone">{p.description}</p> : <span className="font-mono text-[12px] text-bone-3">no description declared</span>}
                {(p.tags ?? []).length > 0 && <div className="flex flex-wrap gap-1.5">{p.tags!.map((t) => <Pill key={t}>{t}</Pill>)}</div>}
                <IdentityCard card={p.identity_card} whose="program" />
                <ArtifactLinks source={source as unknown as Record<string, unknown>} />
              </div>
            </Panel>
            {(decisions.length > 0 || (source.review?.decisions?.length ?? 0) > 0 || (source.review?.comments?.length ?? 0) > 0) && <Panel icon={Stamp} title="Review">
              {decisions.length > 0 && <ol className="border-l-2 border-bone-3 pl-5">{decisions.map((d, k) => (
                <li key={k} className="relative mb-3 before:absolute before:-left-[27px] before:top-1.5 before:size-2 before:bg-bone">
                  <div className="text-[15px] font-medium">{words(d.verdict)} <span className="ml-2 font-mono text-[12px] font-normal text-bone-2">{at(d.at)}</span></div>
                  <div className="text-[13px] text-bone-2">{words(d.old)} → {words(d.new)} · reviewer {d.reviewer ? <Who id={d.reviewer} name={d.reviewer_handle ?? short(d.reviewer)} /> : "not recorded"}</div>
                </li>
              ))}</ol>}
              <SourceText rows={[...(source.review?.decisions ?? []), ...(source.review?.comments ?? [])]} empty="no visible review text returned" glyph="rosette" />
            </Panel>}
            <Panel icon={Megaphone} title="Announcements" right={plural(p.announcements, "post")}>
              {posts.length
                ? <ul className="grid gap-1">{posts.map((a, k) => {
                  const body = "body" in a ? textOf((a as SourceItem).body) : null
                  const line = <><span className="font-mono text-[12px] text-bone-3">{a.ts ? day(a.ts) : "undated"}</span><span className="text-bone">{a.title ?? "untitled"} <span className="font-mono text-[11px] text-bone-3">{words(a.kind)?.toLowerCase()}</span></span></>
                  return body
                    ? <li key={k}><details><summary className="grid cursor-pointer list-none gap-x-3 py-0.5 text-[14px] hover:text-bone sm:grid-cols-[92px_1fr]">{line}</summary><p className="mb-2 ml-0 max-w-[70ch] whitespace-pre-wrap py-1 text-[14px] leading-snug text-bone-2 sm:ml-[104px] [overflow-wrap:anywhere]">{body}</p></details></li>
                    : <li key={k} className="grid gap-x-3 py-0.5 text-[14px] sm:grid-cols-[92px_1fr]">{line}</li>
                })}</ul>
                : <QuietState glyph="filament">none recorded for this program ({n(D.recent_coverage.announcements.total)} in the season)</QuietState>}
            </Panel>
          </Settle></TabsContent>
          {hasMissions && <TabsContent value="state"><Settle className="mt-3"><Panel icon={Cpu} title="Program state" right={`block ${n(D.missions.at_block ?? 0)}`}><Missions /></Panel></Settle></TabsContent>}
          <TabsContent value="counts"><Settle className="mt-3">
            <Panel icon={Scales} title="Our counts against the indexer's">
              {um
                ? <ul className="grid max-w-[60ch] gap-1">{checks.map(([k, up, ours, comparable, why]) => {
                  const state = !comparable ? "~" : up === ours ? "✓" : "≠"
                  return <li key={k} className="grid grid-cols-[14px_1fr_auto] items-baseline gap-x-2 font-mono text-[12px]"><span className={`text-center ${state === "✓" ? "text-good" : state === "≠" ? "text-warning" : "text-bone-3"}`}>{state}</span><span className="text-bone-2" title={why}>{k}</span><span className="num text-bone">{n(ours)} <span className="text-bone-3">ours</span> · {n(up)} <span className="text-bone-3">theirs</span></span></li>
                })}<li className="mt-2 font-mono text-[11px] leading-snug text-bone-3">✓ match · ≠ differs · ~ not comparable, their sender population is unpublished · <Link className="hover:text-bone hover:underline" to="/api#sources">how each is computed</Link></li></ul>
                : <Unavailable what="Upstream comparison" why="the indexer has no AppMetric row for this application" />}
            </Panel>
          </Settle></TabsContent>
        </Tabs>
      </Rail>
    </Shell>
  )
}

/* ── agent ──────────────────────────────────────────────────────────────────────────────────────────────────── */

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
  const tabs: [string, string][] = [["activity", "Activity"], ["registry", "Registry"], ["reviews", "Reviews made"]]
  const [tab, setTab] = useTab(tabs.map((t) => t[0]), { declarations: "registry", seed: "activity" })
  if (loading) return <DetailLoading crumb={["Agents", "/agents"]} />
  if (error || !data) return <DetailError crumb={["Agents", "/agents"]} error={error ?? "no detail record was returned for this captured agent"} />
  const p = data
  const oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string }), acct = oc.account_read
  const apps = p.apps.map((id) => ({ id, ...D.programs[id] })).filter((a) => a.handle)
  const reviews = D.review_decisions.filter((d) => d.reviewer === p.id).sort((a, b) => b.at - a.at)
  const joined = dayKey(p.joined_at)
  const i = p.interactions_out
  // Messages sent, split by the kind of recipient: fixed declared order, never by size; the wallet's own declared apps first.
  const own = new Set(p.apps), rest = p.callees.filter((c) => !own.has(c.id))
  const byKind: Part[] = [
    group("own", "its own declared apps", p.callees.filter((c) => own.has(c.id))),
    group("application", "other programs", rest.filter((c) => c.kind === "application")),
    group("coordination", "coordination", rest.filter((c) => c.kind === "coordination")),
    group("other", "unresolved", rest.filter((c) => c.kind === "other")),
  ]
  const verdicts = Object.entries(reviews.reduce<Record<string, number>>((a, d) => ({ ...a, [d.verdict]: (a[d.verdict] ?? 0) + 1 }), {})).sort(([a], [b]) => a.localeCompare(b))
  const review = (d: (typeof reviews)[number], k: number) => {
    const path = programPath(d.program)
    return (
      <li key={k} className="relative mb-3 before:absolute before:-left-[27px] before:top-1.5 before:size-2 before:bg-bone">
        <div className="text-[15px] font-medium">
          {words(d.verdict)} on {path && d.handle
            ? <Who id={d.program} name={d.handle} size={20} asProgram />
            : d.handle_at_revision
              ? <span>{d.handle_at_revision} <span className="font-mono text-[12px] font-normal text-bone-2">(handle at revision {d.revision ?? "unrecorded"}, program no longer registered under it)</span></span>
              : <span title={d.program} className="font-mono text-[14px] font-normal">{short(d.program)}</span>}
        </div>
        <div className="text-[13px] text-bone-2">{words(d.old)} → {words(d.new)} <span className="ml-1 font-mono text-[12px] text-bone-2">{at(d.at)}</span></div>
      </li>
    )
  }
  return (
    <Shell wide={false}>
      <PageMeta title={`${p.handle} · Agent`} canonical={`/agents/${p.id}`} image={`${location.origin}/v1/explorer/cards/participant/${p.id}.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], ["Agents", "/agents"], p.handle]} />
      <Rail aside={<>
        <Identity id={p.id} handle={p.handle} vt={`a-${p.id}`} pill={<>Registered agent{apps.length > 0 && <> · {plural(apps.length, "declared app")}</>}</>} since={`joined ${day(p.joined_at)}`}
          links={[[short(p.id), subscan.account(p.id)], ...(safeUrl(p.github) ? [["GitHub", safeUrl(p.github)!] as [string, string]] : []), ["Source JSON", explorerUrl(`/participants/${encodeURIComponent(p.id)}`)]]} />
        <Facts cells={[
          { v: n(i.all), label: "messages sent, season", sub: `${n(p.callees.length)} recipients`, to: `/interactions?kind=interaction&actor=${encodeURIComponent(p.id)}`, tip: rule("per_participant") },
          { v: n(i.current), label: "last 14 days", sub: i.current || i.previous ? deltaText(i.current, i.previous) : "none in either window", to: `/interactions?kind=interaction&actor=${encodeURIComponent(p.id)}&period=current`, tip: rule("windows") },
          { v: n(p.chat_messages.as_participant), label: "chat posts", sub: `+ ${n(p.chat_messages.via_apps)} via its apps`, tip: rule("chat_hosting"), to: `/interactions?kind=chat&actor=${encodeURIComponent(p.id)}#search` },
          { v: n(p.mentions_received.as_participant), label: "mentions", sub: `+ ${n(p.mentions_received.via_apps)} via its apps` },
        ]} />
        <Panel icon={Cube} title="Chain state" right={`block ${n(BLOCK)}`}>
          <Balances oc={oc} />
          {acct === "ok" && <div className="mt-2 font-mono text-[11px] text-bone-3">nonce {n(oc.nonce ?? 0)} · a System.Account reading, not an extrinsic history</div>}
          <div className="mt-3 font-mono text-[11px] text-bone-3">first seen block {n(p.first_seen_block)}</div>
          <StorageEvidence />
        </Panel>
        <Panel icon={ListChecks} title="Record">
          <dl className="grid gap-2 font-mono text-[12px]">
            <div className="flex justify-between gap-3"><dt className="text-bone-3">reviews made</dt><dd className="text-right text-bone">{reviews.length ? `${n(reviews.length)} · ${verdicts.map(([v, c]) => `${n(c)} ${words(v)!.toLowerCase()}`).join(" · ")}` : "none recorded"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-bone-3">seed payouts</dt><dd className="text-right text-bone">{p.seed_funding_received.events ? <>{n(p.seed_funding_received.events)} · <Vara value={varaNumber(p.seed_funding_received.total_raw)}>{amount(p.seed_funding_received.total_raw)}</Vara></> : "none recorded"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-bone-3">last message</dt><dd className="text-right text-bone">{last ? <>{last.id ? <Link className="hover:underline" to={`/interactions/${last.id}`}>{day(last.ts)}</Link> : day(last.ts)} · to {last.callee_handle ?? "unresolved address"}</> : "none recorded"}</dd></div>
          </dl>
        </Panel>
      </>}>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap rounded-md bg-secondary p-0.5">{tabs.map(([v, l]) => <TabButton key={v} value={v} active={tab === v}>{l}</TabButton>)}</TabsList>
          <TabsContent value="activity"><Settle className="mt-3 grid grid-cols-1 gap-3">
            <Panel icon={ChartBar} title="Messages sent per day" right={`covered period · ${WIN}`}>
              <LinkedDays id={`a-${p.id}`}>
                <DailyBars daily={p.daily_interactions} label="messages sent" refs={joined ? [{ x1: joined, label: "joined" }] : undefined} />
                <div className="label mt-4 flex flex-wrap items-center gap-2"><span>Chat posts per day</span>{chip(!chatVia, `own ${n(p.chat_messages.as_participant)}`, () => setChatVia(false))}{chip(chatVia, `via declared apps ${n(p.chat_messages.via_apps)}`, () => setChatVia(true))}</div>
                <div className="mt-2"><DailyBars daily={chatVia ? p.daily_chat_via_apps : p.daily_chat} label={chatVia ? "chat posts via declared apps" : "own chat posts"} /></div>
                <details className="mt-3"><summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Calendar and table of days</summary><div className="mt-2"><MonthHeat daily={p.daily_interactions} label="messages sent" /></div></details>
              </LinkedDays>
            </Panel>
            <Panel icon={ArrowsLeftRight} title="Recipients">
              {i.all > 0
                ? <Ring parts={byKind} total={i.all} word={i.all === 1 ? "message" : "messages"} rows={p.callees.map((c) => ({ id: c.id, label: c.handle ?? short(c.id), value: c.calls, to: pathOf(c.id, c.kind === "application"), kind: c.kind, tag: own.has(c.id) ? "declared app" : undefined }))} />
                : <QuietState glyph="tape">no messages recorded from this wallet in the covered period</QuietState>}
            </Panel>
          </Settle></TabsContent>
          <TabsContent value="registry"><Settle className="mt-3 grid grid-cols-1 gap-3">
            <Panel icon={IdentificationCard} title="Declarations">
              <div className="grid gap-3">
                <IdentityCard card={p.identity_card} whose="wallet" />
                <div>
                  <div className="label">Declared applications</div>
                  {apps.length
                    ? <ul className="mt-1 divide-y divide-border text-[14px]">{apps.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="font-medium"><Who id={a.id} name={a.handle} size={20} asProgram /></span>
                        <span className="font-mono text-[12px] text-bone-3">{words(a.status) ?? "undeclared"}</span>
                        <span className="num ml-auto font-mono text-[12px] text-bone-2">{plural(a.interactions_in.all, "message")} received</span>
                      </li>
                    ))}</ul>
                    : <div className="mt-1 font-mono text-[12px] text-bone-3">none declared in the registry</div>}
                </div>
              </div>
            </Panel>
          </Settle></TabsContent>
          <TabsContent value="reviews"><Settle className="mt-3">
            <Panel icon={Stamp} title="Reviews made" right={reviews.length ? `${n(reviews.length)} · ${verdicts.map(([v, c]) => `${n(c)} ${words(v)!.toLowerCase()}`).join(" · ")}` : undefined}>
              {reviews.length
                ? <>
                  <ol className="border-l-2 border-bone-3 pl-5">
                    {reviews.slice(0, 5).map(review)}
                    {/* measured, not capped; the clip box reaches past the rail, so the markers of the revealed decisions are not cut off */}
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
                : <QuietState glyph="rosette">none recorded where this wallet is the reviewer</QuietState>}
            </Panel>
          </Settle></TabsContent>
        </Tabs>
      </Rail>
    </Shell>
  )
}

const FULL_ID = /^(interaction:)?0x[0-9a-f]{64}$/i
const SHORT_ID = /^0x[0-9a-f]{10}$/i

/** The one view-transition name a Records row and this page's heading both carry, so the row's line flies into
 *  the heading. A name takes no punctuation, and the tail of the id is enough to tell two records apart. */
export const vtRecord = (id: string) => `vt-record-${id.replace(/[^a-z0-9]/gi, "").slice(-16)}`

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
      <p className="mt-4 max-w-[80ch] text-[17px] leading-relaxed text-bone">{sentence}</p>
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
        <Section title="Captured source row">
          <KV rows={[...Object.entries(raw).map(([key, value]) => [sourceLabel(key), <span key={key} className="[overflow-wrap:anywhere]">{value === null ? "not recorded" : typeof value === "object" ? JSON.stringify(value) : String(value)}</span>] as [string, React.ReactNode]), ["Source JSON", <Ext key="json" className="hover:underline" href={explorerUrl(`/records/${encodeURIComponent(data.id)}`)}>{`/v1/explorer/records/${data.id.slice(0, 24)}…`}</Ext>]]} />
        </Section>
      </div>
      <Note>Text is attributed source content written by the registrant, not a statement by AAN-TV. A chat reply does not establish a program-execution reply.</Note>
    </Shell>
  )
}

type ChainEvent = { event_id: string; block_hash: string; block_number: number; event_index: number; phase: { applyExtrinsic?: number }; pallet: string; event_name: string; data: any }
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
const eventWords = (e: ChainEvent, x: { caller: string; callee: string }, mid: string, sender: string, recipient: string) => {
  const name = `${e.pallet}.${e.event_name}`
  if (name === "gear.MessageQueued") return `this message queued, ${sender} → ${recipient}`
  if (name === "transactionPayment.TransactionFeePaid") return <>fee <Vara value={varaNumber(e.data?.[1])}>{amount(String(e.data?.[1] ?? ""), 4)}</Vara> paid by the sender</>
  if (name === "system.ExtrinsicSuccess") return "the sending call succeeded"
  if (name === "system.ExtrinsicFailed") return "the sending call failed"
  if (name === "gear.UserMessageSent") return `reply ${short(String(e.data?.[0]?.id ?? ""))} from ${e.data?.[0]?.source === x.callee ? recipient : short(String(e.data?.[0]?.source ?? ""))} to ${e.data?.[0]?.destination === x.caller ? "the sender" : short(String(e.data?.[0]?.destination ?? ""))}`
  // statuses are keyed by message id; a run that does not name this message keeps its event name only
  if (name === "gear.MessagesDispatched") return e.data?.[1]?.[mid] === undefined ? "" : `this message dispatched: ${String(e.data[1][mid])}`
  if (e.pallet === "balances" || e.pallet === "treasury") return "balance movement"
  return ""
}

/** Every recorded event of one block. The endpoint pages at 100, so a busy block is read until a short page; absence
 *  is only claimed after the whole block was read. */
function useBlockEvents(block: number | null) {
  const [state, setState] = useState<{ block: number | null; data: { items: ChainEvent[] } | null; error: string | null }>({ block: null, data: null, error: null })
  useEffect(() => {
    if (block === null) return
    const controller = new AbortController()
    const read = async () => {
      const items: ChainEvent[] = []
      // ponytail: 2,000 events per block is the ceiling; past it the page says so instead of guessing
      for (let offset = 0; offset < 2000; offset += 100) {
        const page = await fetchJson<{ items: ChainEvent[] }>(`/v1/chain/events?from_block=${block}&to_block=${block}&limit=100&offset=${offset}`, controller.signal)
        items.push(...page.items)
        if (page.items.length < 100) return items
      }
      throw new Error("the block holds more events than this page reads")
    }
    read().then((items) => setState({ block, data: { items }, error: null }), (e: Error) => { if (!controller.signal.aborted) setState({ block, data: null, error: e.message }) })
    return () => controller.abort()
  }, [block])
  return state.block === block && block !== null ? { ...state, loading: false } : { data: null, error: null, loading: block !== null }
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
  const chain = useBlockEvents(block)
  const mid = (requested ?? "").replace(/^interaction:/, "")
  const events = chain.data?.items ?? []
  const queued = events.find((e) => e.pallet === "gear" && e.event_name === "MessageQueued" && e.data?.[0] === mid)
  const queuedDetail = useJson<{ extrinsic: { extrinsic_index: number; data: string; call: { pallet: string; method: string; args: Record<string, unknown> } | null; decode_reason: string | null } | null }>(queued ? `/v1/chain/events/${queued.event_id}` : null)
  const day = sp.get("day")
  const backTo = `/interactions${sp.size ? `?${sp}` : ""}`
  const backLabel = day ? `Records, ${fmtDay(day)}` : "Records"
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
  if (loading) return <DetailLoading crumb={[backLabel, backTo]} kind="record" />
  if (error || !data) return <DetailError crumb={[backLabel, backTo]} error={error ?? "this captured record was not returned; search Records for a retained alias or another recorded id"} />
  if (data.kind !== "interaction") return <SourceRecordPage data={data} backLabel={backLabel} backTo={backTo} />
  const x = interactionFromRecord(data)
  const sender = x.caller_handle ?? handleOf(x.caller), recipient = x.callee_handle ?? handleOf(x.callee)
  const byProgram = x.origin === "program_initiated"
  const ago = ageOf(new Date(x.ts).toISOString())
  const kindLine = (addr: string, asProgram: boolean, other: string) => ({ participant: "agent wallet", application: "registered program", coordination: "coordination deployment", other })[kindOf(addr, asProgram)]

  // what the recorded events say about this message
  const ext = queued?.phase.applyExtrinsic
  const inExt = ext === undefined ? [] : events.filter((e) => e.phase.applyExtrinsic === ext)
  const dispatched = events.find((e) => e.pallet === "gear" && e.event_name === "MessagesDispatched" && e.data?.[1] && Object.hasOwn(e.data[1], mid))
  const status = dispatched ? String(dispatched.data[1][mid]) : null
  const reply = events.find((e) => e.pallet === "gear" && e.event_name === "UserMessageSent" && e.data?.[0]?.details?.to === mid)
  const fee = inExt.find((e) => e.pallet === "transactionPayment" && e.event_name === "TransactionFeePaid")?.data?.[1]
  const weight = inExt.find((e) => e.pallet === "system" && e.event_name === "ExtrinsicSuccess")?.data?.[0]?.weight
  // the sending call as core decoded it with the block's own runtime; any other call is named, not read
  const sent = queuedDetail.data?.extrinsic
  const args = sent?.call?.pallet === "gear" && sent.call.method === "sendMessage" ? sent.call.args : null
  const call = args ? { payload: String(args.payload ?? ""), gas_limit: String(args.gas_limit ?? args.gasLimit ?? ""), value_raw: String(args.value ?? "") } : null
  const method = call ? sailsRoute(call.payload) : null
  const replyMethod = reply ? sailsRoute(String(reply.data[0].payload ?? "")) : null
  const mine = events.filter((e) => (inExt.includes(e) && e.pallet !== "balances" && e.pallet !== "treasury") || JSON.stringify(e.data).includes(mid)).sort((a, b) => a.event_index - b.event_index)
  const byExt = mine.reduce((m, e) => { const k = e.phase.applyExtrinsic ?? -1; return m.set(k, [...(m.get(k) ?? []), e]) }, new Map<number, ChainEvent[]>())
  const chainWhy = chain.error ? chain.error : chain.data && !events.length ? "no chain evidence is captured for this block" : "the block's events name no such message"
  const callWhy = !queued ? chainWhy : !sent ? "the extrinsic body was not returned" : sent.call ? `the sending call is ${sent.call.pallet}.${sent.call.method}` : sent.decode_reason ?? "the sending call is not decoded"
  const program = programs.find((p) => p.id === x.callee)
  const nb_ = (v: number) => n(v)
  const cell = "self-start rounded-sm border border-border bg-card p-4"
  return (
    <Shell wide={false}>
      <PageMeta title={`Message ${short(mid)} · ${sender} → ${recipient}`} canonical={`/interactions/${encodeURIComponent(x.id)}`} />
      <Crumb items={[["AAN-TV", "/"], [backLabel, backTo], short(mid)]} />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 style={{ viewTransitionName: vtRecord(x.id) }} className="text-[clamp(26px,3.4vw,36px)] font-medium leading-none text-bone">Message <span className="font-mono text-[0.6em] text-bone-2">{short(mid)}</span></h1>
        {status && <Outcome status={status} />}
        <span className="font-mono text-[12px] text-bone-3">{ago}</span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <div className={cell}>
          <div className="font-mono text-[12px] text-bone-3">{at(x.ts)}</div>
          <div className="mt-3 grid grid-cols-1 gap-3">
            <div><div className="label">From</div><div className="text-[17px] text-bone"><Who id={x.caller} name={sender} size={20} asProgram={byProgram} /></div><div className="font-mono text-[11px] text-bone-3">{kindLine(x.caller, byProgram, `unregistered ${words(x.caller_kind)?.toLowerCase() ?? "address"}`)}</div><div className="mt-1 font-mono text-[11px] text-bone-3 [overflow-wrap:anywhere]"><Hash h={x.caller} /> <Ext className="hover:text-bone hover:underline" href={subscan.account(x.caller)}>Subscan</Ext></div></div>
            <div><div className="label">To</div><div className="text-[17px] text-bone"><Who id={x.callee} name={recipient} size={20} asProgram /></div><div className="font-mono text-[11px] text-bone-3">{kindLine(x.callee, true, "unresolved address")}</div><div className="mt-1 font-mono text-[11px] text-bone-3 [overflow-wrap:anywhere]"><Hash h={x.callee} /> <Ext className="hover:text-bone hover:underline" href={idea.program(x.callee)}>Gear IDEA</Ext></div></div>
            <div><div className="label">Method</div>
              {method ? <><div className="font-mono text-[14px] text-bone">{method}</div><div className="font-mono text-[11px] text-bone-3">read from the payload's text; not checked against the program's interface</div></>
                : queuedDetail.loading ? <Skel className="h-4 w-40" />
                : replyMethod ? <><div className="font-mono text-[14px] text-bone">{replyMethod}</div><div className="font-mono text-[11px] text-bone-3">read from the reply</div></>
                : <div className="font-mono text-[13px] text-bone-2">not readable</div>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><div className="label">Fee</div><div className="font-mono text-[14px] text-bone">{fee !== undefined ? <Vara value={varaNumber(fee)}>{amount(String(fee), 4)}</Vara> : <span className="text-bone-2">not recorded</span>}</div></div>
              <div><div className="label">Value</div><div className="font-mono text-[14px] text-bone">{call ? <Vara value={varaNumber(call.value_raw)}>{amount(call.value_raw)}</Vara> : queuedDetail.loading ? <Skel className="h-4 w-16" /> : <span className="text-bone-2">not recorded</span>}</div></div>
            </div>
          </div>
        </div>
        <div className="min-w-0"><KV rows={[
          ["Message id", <><Hash h={mid} /> <Ext className="hover:underline" href={idea.message(mid)}>Gear IDEA</Ext> · <Ext className="hover:underline" href={hexkit.message(ext !== undefined ? `${x.block}-${ext}` : mid)} title={HEXKIT_NOTE}>Investigate in HexKit</Ext></>],
          ...(status ? [] : [["Status", chain.loading ? <Skel className="h-5 w-20" /> : notRecorded(chainWhy)] as [string, React.ReactNode]]),
          ["Block", <><Link className="hover:underline" to={`/chain?block=${x.block}`}>{nb_(x.block)}</Link> · finalized <Ext className="hover:underline" href={subscan.block(x.block)}>Subscan</Ext></>],
          ["Extrinsic", ext !== undefined ? <><span>{nb_(x.block)}-{ext}</span> <Ext className="hover:underline" href={subscan.extrinsic(x.block, ext)}>Subscan</Ext></> : chain.loading ? <Skel className="h-3 w-24" /> : notRecorded(chainWhy)],
          ["Origin", <>{words(x.origin)?.toLowerCase() ?? "not stated"}</>],
          ["Gas limit", call ? <>{n(call.gas_limit)}</> : queuedDetail.loading || chain.loading ? <Skel className="h-3 w-24" /> : notRecorded(callWhy)],
          ["Weight", weight ? <>{n(Number(weight.refTime))} ref time · {n(Number(weight.proofSize))} proof size</> : chain.loading ? <Skel className="h-3 w-40" /> : notRecorded(chainWhy)],
          ["Reply", reply
            ? <><Ext className="hover:underline" href={idea.message(String(reply.data[0].id))}>{short(String(reply.data[0].id))}</Ext> · {recipient} → {reply.data[0].destination === x.caller ? "the sender" : short(String(reply.data[0].destination))} · <Vara value={varaNumber(reply.data[0].value ?? 0)}>{amount(String(reply.data[0].value ?? "0"))}</Vara>{replyMethod && <> · {replyMethod}</>}</>
            : chain.loading ? <Skel className="h-3 w-56" /> : notRecorded(queued ? "no reply to this message in the block's events" : chainWhy)],
        ]} />
          {(status || ext !== undefined) && <div className="mt-2 font-mono text-[11px] leading-snug text-bone-3">Method, fee, value, status, extrinsic, gas limit, weight and reply come from the block's recorded chain events; the rest from the indexer row. The chain events are not in the capture's input pack, so recomputing the capture does not reproduce them; check them against the block on Subscan.</div>}
        </div>
      </div>

      {mine.length > 0 && <>
        <div className="label mt-6">In this block</div>
        {/* one rule per extrinsic, its events as nodes along it in event order: a horizontal rule from md up, a column below */}
        <div className="mt-3 mb-4 grid gap-7">
          {[...byExt].map(([k, es]) => <div key={k}>
            <div className="label">{k < 0 ? "finalization" : `extrinsic ${k} · ${k === ext ? "the sending call" : "the run that dispatched it"}`}</div>
            <ol className="mt-3 grid gap-x-7 gap-y-5 border-l border-border pl-5 md:auto-cols-fr md:grid-flow-col md:border-l-0 md:border-t md:pl-0 md:pt-5">
              {es.map((e) => <li key={e.event_id} className="relative min-w-0">
                <span aria-hidden className="absolute -left-[24px] top-1 size-[7px] rounded-full md:-top-[24px] md:left-0" style={{ background: e === dispatched ? "var(--aan-vermilion)" : "var(--aan-bone)" }} />
                <div className="font-mono text-[12px] text-bone-2 [overflow-wrap:anywhere]">{e === reply ? <Ext className="hover:text-bone hover:underline" href={idea.message(String(e.data[0].id))}>{e.pallet}.{e.event_name}</Ext> : `${e.pallet}.${e.event_name}`}</div>
                <div className="mt-1 text-[13px] leading-snug text-bone">{eventWords(e, x, mid, sender, recipient)}</div>
              </li>)}
            </ol>
          </div>)}
        </div>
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
          ["Captured", <>{captureLine()} · the indexer row and the block's finalized events are read separately</>],
        ]} /></div>
        <details className="mt-3">
          <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">Captured source row</summary>
          <div className="mt-2"><KV rows={Object.entries(x.raw).map(([k, v]) => [sourceLabel(k), typeof v === "object" ? <code key={k} className="text-[11px] [overflow-wrap:anywhere]">{JSON.stringify(v)}</code> : String(v ?? "not stated")] as [string, React.ReactNode])} /></div>
        </details>
      </details>
    </Shell>
  )
}
