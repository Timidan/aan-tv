import { useId } from "react"
import { Area, AreaChart, Bar, BarChart, ReferenceArea, ReferenceLine, XAxis, YAxis, usePlotArea } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Unavailable } from "@/Shell"
import { fmtDay, n } from "@/lib/data"

/* Shared chart pieces use the index.css colour tokens. Every series: isAnimationActive={false}. */

export const TICK = { fill: "var(--aan-bone-2)", fontSize: 11, fontFamily: "Geist Mono" }

/** The body of a shadcn Tooltip: TooltipContent, dark and flat like ChartTooltipContent, with no arrow and no entrance. */
export const Tip = TooltipContent

/** A panel's method note behind a "?" beside its title: the explanation stays one hover or focus away, off the page. */
export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={`How ${label.toLowerCase()} is read`} className="-my-1 grid size-6 shrink-0 place-items-center rounded-[2px] font-mono text-[12px] leading-none text-bone-3 hover:text-bone">?</button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-[min(24rem,calc(100vw-16px))] font-sans text-[13px] leading-relaxed">{children}</TooltipContent>
    </Tooltip>
  )
}

/** Recharts wraps tick text at spaces; keep composed labels on one line. */
export const nb = (s: string) => s.replace(/ /g, "\u00a0")
/** The one rule for "·" on every page: parts joined so a line can end on the dot but never start with it. */
export const dot = (xs: string[]) => xs.join("\u00a0· ")

/** One tooltip row for ChartTooltipContent's formatter: swatch, name, number. It wraps rather than outgrow a narrow
 *  chart; `stack` puts the number on its own line under the name. */
export function Row({ color, name, value, stack = false }: { color?: string; name: React.ReactNode; value: React.ReactNode; stack?: boolean }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5">
      {color && <i className="size-2.5 shrink-0 rounded-[2px]" style={{ background: color }} />}
      {/* grows from zero, so a long name wraps beside its swatch instead of leaving the swatch alone on a line */}
      <span className="flex-1 text-muted-foreground">{name}</span>
      <span className={`font-mono text-foreground tabular-nums ${stack ? "basis-full" : "ml-auto pl-3 whitespace-nowrap"}`}>{value}</span>
    </div>
  )
}

/* One log-bin scale for every heatmap cell and binned count: zero is a recorded zero, then log bins of series-1. */
const mix = (p: number) => `color-mix(in oklab, var(--series-1) ${p}%, var(--card))`
export const BINS = [["0", "var(--grid)"], ["1–9", mix(35)], ["10–99", mix(60)], ["100–999", mix(82)], [`${n(1000)}+`, "var(--series-1)"]] as const
export const shade = (v: number) => BINS[v <= 0 ? 0 : Math.min(4, Math.floor(Math.log10(v)) + 1)][1]
export function Scale({ unit = "messages" }: { unit?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-bone-2">
      {BINS.map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px]" style={{ background: c }} />{l}</span>)}
      <span className="text-bone-3">{unit}, log bins</span>
    </div>
  )
}

const uid = (id: string) => id.replace(/[^\w-]/g, "")

export type Part = { key: string; label: string; value: number; color: string; hatch?: boolean; glyph?: string }
/** A hatched part (a failed read) keeps its colour as stripes, in the bar and in its legend swatch. */
export const swatch = (p: Part) => (p.hatch ? `repeating-linear-gradient(45deg, ${p.color} 0 2px, transparent 2px 4px)` : p.color)
/** Segment widths in px across a plot `w` wide: every part at least 3px plus the 2px gap after it, the rest shared by
 *  value, so a part that is large enough keeps exactly its proportional width. */
const spans = (vs: number[], w: number) => {
  const min = vs.map((_, i) => (i < vs.length - 1 ? 5 : 3))
  const tot = vs.reduce((a, v) => a + v, 0)
  const small = vs.map((v, i) => (v / tot) * w < min[i])
  const rest = w - vs.reduce((a, _, i) => a + (small[i] ? min[i] : 0), 0)
  const big = vs.reduce((a, v, i) => a + (small[i] ? 0 : v), 0)
  return vs.map((v, i) => (small[i] ? min[i] : (v / big) * rest))
}
/** One segment placed by `spans`, so a single program is never a sliver lost against its neighbour; every segment but
 *  the last stops 2px short. */
function Seg({ i, vals, y, height, fill }: { i: number; vals: number[]; y?: number; height?: number; fill?: string }) {
  const plot = usePlotArea()
  if (!plot) return null
  const w = spans(vals, plot.width)
  const x = plot.x + w.slice(0, i).reduce((a, v) => a + v, 0)
  return <rect x={x} y={y} width={i < vals.length - 1 ? w[i] - 2 : w[i]} height={height} fill={fill} />
}

/** Part of a whole as one flat stacked bar (the sample's "Where queued messages went", laid flat): segments in
 *  declared order, never sorted; the exact count of every part in the legend. A zero part is listed with 0 and not
 *  drawn. All parts 0 is a quiet track with words; `unavailable` (the reason) renders the shared Unavailable block.
 *  With a legend the bar is hidden from screen readers, since the legend says the counts; without one it is an image
 *  named by `ariaLabel`. */
export function CompositionBar({ parts, height = 8, legend = "inline", unit, unavailable, ariaLabel }: {
  parts: Part[]
  height?: number
  legend?: "inline" | "column" | "none"
  /** tooltip unit, e.g. "apps" */
  unit?: string
  unavailable?: string
  ariaLabel: string
}) {
  const id = `cb${uid(useId())}`
  if (unavailable) return <Unavailable why={unavailable} />
  const total = parts.reduce((a, p) => a + p.value, 0)
  if (total === 0) return (
    <div>
      <div className="w-full rounded-[2px]" style={{ height, background: "var(--grid)" }} aria-hidden />
      <div className="mt-1.5 font-mono text-[12px] text-bone-2">none recorded</div>
    </div>
  )
  const drawn = parts.filter((p) => p.value > 0)
  const vals = drawn.map((p) => p.value)
  return (
    <div className="min-w-0">
      <div {...(legend === "none" ? { role: "img", "aria-label": ariaLabel } : { "aria-hidden": true })}>
        <ChartContainer config={{}} className="aspect-auto w-full" style={{ height }} initialDimension={{ width: 320, height }}>
          <BarChart data={[{ name: "all", ...Object.fromEntries(drawn.map((p) => [p.key, p.value])) }]} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
            {drawn.some((p) => p.hatch) && (
              <defs>
                {drawn.filter((p) => p.hatch).map((p) => (
                  <pattern key={p.key} id={`${id}-${p.key}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="6" height="6" fill={p.color} fillOpacity={0.3} /><rect width="3" height="6" fill={p.color} />
                  </pattern>
                ))}
              </defs>
            )}
            <XAxis type="number" hide domain={[0, total]} />
            <YAxis type="category" dataKey="name" hide />
            <ChartTooltip shared={false} isAnimationActive={false} cursor={false} allowEscapeViewBox={{ x: false, y: true }} content={
              <ChartTooltipContent hideLabel formatter={(v, _n, item) => {
                const p = parts.find((x) => x.key === item.dataKey)
                return <Row stack color={p && swatch(p)} name={p?.label} value={`${n(Number(v))} of ${n(total)}${unit ? ` ${unit}` : ""}`} />
              }} />
            } />
            {drawn.map((p, i) => <Bar key={p.key} dataKey={p.key} name={p.label} stackId="a" barSize={height} fill={p.hatch ? `url(#${id}-${p.key})` : p.color} shape={<Seg i={i} vals={vals} />} isAnimationActive={false} />)}
          </BarChart>
        </ChartContainer>
      </div>
      {legend !== "none" && (
        <ul className={`mt-1.5 flex font-mono text-[12px] text-bone-2 ${legend === "column" ? "flex-col gap-1" : "flex-wrap gap-x-3 gap-y-1"}`}>
          {parts.map((p) => (
            <li key={p.key} className="flex min-w-0 items-center gap-1.5">
              {p.glyph ? <span aria-hidden className="inline-block w-3 shrink-0 text-center" style={p.hatch ? { background: swatch(p), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } : { color: p.color }}>{p.glyph}</span> : <i aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: swatch(p) }} />}
              <span className="min-w-0"><b className="num font-medium text-bone">{n(p.value)}</b> {p.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Agreement for one comparable check: match in series-1, differ in bone-3, exact counts in the legend
 *  ("95 match · 2 differ"). Never a ring or a gauge; a check that is not comparable stays text. */
export function MatchBar({ match, total, unit, label }: { match: number; total: number; unit: string; label: string }) {
  return (
    <CompositionBar unit={unit} ariaLabel={`${label}: ${n(match)} of ${n(total)} ${unit} match, ${n(total - match)} differ`} parts={[
      { key: "match", label: "match", value: match, color: "var(--series-1)" },
      { key: "differ", label: "differ", value: total - match, color: "var(--aan-bone-3)" },
    ]} />
  )
}

/** A date (x1) or a span (x1 to x2) on an existing time chart, as YYYY-MM-DD category keys. */
export type DateRef = { x1: string; x2?: string; label: string }
const REF = { stroke: "var(--aan-bone-3)", strokeWidth: 1, strokeDasharray: "3 3" }
/** Just above the plot, so it never covers a bar (a chart with date marks keeps a 20px top margin), on whichever side
 *  of the mark has more room. */
function RefLabel({ viewBox, text }: { viewBox?: { x: number; y: number; width: number; height: number }; text: string }) {
  const plot = usePlotArea()
  if (!viewBox) return null
  const left = !!plot && viewBox.x + viewBox.width / 2 > plot.x + plot.width / 2
  return (
    <text x={left ? viewBox.x + viewBox.width - 4 : viewBox.x + 4} y={viewBox.y - 6} textAnchor={left ? "end" : "start"} fontFamily="Geist Mono" fontSize={11} fill="var(--aan-bone-2)" stroke="var(--card)" strokeWidth={3} paintOrder="stroke">{text}</text>
  )
}
/** One style for every date marker: a 1px dashed bone-3 line at the start of the day, or a faint band over whole
 *  days, with its label in Geist Mono 11px bone-2. Uses the chart's own x axis; a date outside it is not drawn. */
export const dateRef = (r: DateRef) => r.x2
  ? <ReferenceArea key={`${r.x1}-${r.x2}`} x1={r.x1} x2={r.x2} {...REF} fill="var(--aan-bone)" fillOpacity={0.06} label={<RefLabel text={r.label} />} />
  : <ReferenceLine key={r.x1} x={r.x1} position="start" {...REF} label={<RefLabel text={r.label} />} />

/** A cumulative count as a step area sparkline: one hidden axis, a tooltip per day, the end value printed. */
export function CumulativeStep({ points, label, height = 48 }: { points: { date: string; value: number }[]; label: string; height?: number }) {
  const id = `cs${uid(useId())}`
  const end = points.at(-1)?.value ?? 0
  return (
    <div className="min-w-0">
      <ChartContainer config={{ value: { label, color: "var(--series-1)" } }} className="aspect-auto w-full" style={{ height }} initialDimension={{ width: 320, height }}>
        <AreaChart data={points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.8} />
              <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.1} />
            </linearGradient>
          </defs>
          <XAxis dataKey="date" hide />
          <ChartTooltip isAnimationActive={false} cursor={false} content={<ChartTooltipContent labelFormatter={(v) => fmtDay(String(v), true)} formatter={(v) => <Row color="var(--series-1)" name={label} value={`${n(Number(v))} of today's ${n(end)}`} />} />} />
          <Area dataKey="value" type="step" stroke="var(--color-value)" strokeWidth={1.5} fill={`url(#${id})`} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
      <div className="mt-1 font-mono text-[11px] text-bone-2"><b className="num font-medium text-bone">{n(end)}</b> {label}</div>
    </div>
  )
}
