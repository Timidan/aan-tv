import { useId, useRef, useState } from "react"
import { Area, AreaChart, Bar, BarChart, ReferenceLine, XAxis, YAxis, usePlotArea } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Unavailable } from "@/Shell"
import { fmtDay, n } from "@/lib/data"

/* Shared chart pieces use the index.css colour tokens. Every series: isAnimationActive={false}. */

export const TICK = { fill: "var(--soft)", fontSize: 14, fontFamily: "B612" }

/** The body of a tooltip: a slip of paper, with no arrow and no entrance. */
export const Tip = TooltipContent

/** A tooltip a finger can open: Radix closes on every press and ignores touch, so a tap toggles it here, while hover,
 *  focus and Escape stay Radix's. Only around a trigger that does nothing else; a link keeps its click. */
export function TapTip({ tip, side = "top", className, children }: { tip: React.ReactNode; side?: "top" | "bottom"; className?: string; children: React.ReactElement }) {
  const [open, setOpen] = useState(false)
  const was = useRef(false)
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild onPointerDown={() => { was.current = open }} onClick={(e) => { e.preventDefault(); setOpen(!was.current) }}>{children}</TooltipTrigger>
      <TooltipContent side={side} className={className}>{tip}</TooltipContent>
    </Tooltip>
  )
}

/** A panel's method note behind a "?" beside its title: the explanation stays one hover, focus or tap away, off the page. */
export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <TapTip side="bottom" tip={children}>
      <button type="button" aria-label={`How ${label.toLowerCase()} is read`} className="lk-ask">?</button>
    </TapTip>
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
      {color && <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />}
      {/* grows from zero, so a long name wraps beside its swatch instead of leaving the swatch alone on a line */}
      <span className="flex-1 text-soft">{name}</span>
      <span className={`text-ink tabular-nums ${stack ? "basis-full" : "ml-auto pl-3 whitespace-nowrap"}`}>{value}</span>
    </div>
  )
}

/** Read and empty: a groove with nothing in it. The rest of a bar's track looks the same. */
export const EMPTY = "var(--well)"

/* One log-bin scale for every heatmap cell and binned count: zero is a recorded zero, then log bins of series-1. */
const mix = (p: number) => `color-mix(in oklab, var(--series-1) ${p}%, var(--sheet))`
export const BINS = [["0", EMPTY], ["1–9", mix(35)], ["10–99", mix(60)], ["100–999", mix(82)], [`${n(1000)}+`, "var(--series-1)"]] as const
export const shade = (v: number) => BINS[v <= 0 ? 0 : Math.min(4, Math.floor(Math.log10(v)) + 1)][1]
export function Scale({ unit = "messages" }: { unit?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-soft">
      {BINS.map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><i className="size-2.5" style={{ background: c }} />{l}</span>)}
      <span className="text-soft">{unit}</span>
    </div>
  )
}

const uid = (id: string) => id.replace(/[^\w-]/g, "")

export type Part = { key: string; label: string; value: number; color: string; hatch?: boolean; hollow?: boolean; glyph?: string }
/** A hatched part (a failed read) keeps its colour as stripes and a hollow one (a recorded none) as an outline, in the
 *  bar and in its legend swatch. */
export const swatch = (p: Part) => p.hatch ? `repeating-linear-gradient(45deg, ${p.color} 0 2px, transparent 2px 4px)`
  : p.hollow ? `linear-gradient(var(--sheet), var(--sheet)) center / calc(100% - 2px) calc(100% - 2px) no-repeat, ${p.color}` : p.color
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
function Seg({ i, vals, hollow, y = 0, height = 0, fill }: { i: number; vals: number[]; hollow?: boolean; y?: number; height?: number; fill?: string }) {
  const plot = usePlotArea()
  if (!plot) return null
  const w = spans(vals, plot.width)
  const x = plot.x + w.slice(0, i).reduce((a, v) => a + v, 0)
  const width = i < vals.length - 1 ? w[i] - 2 : w[i]
  return hollow ? <rect x={x + 0.5} y={y + 0.5} width={width - 1} height={height - 1} fill="none" stroke={fill} /> : <rect x={x} y={y} width={width} height={height} fill={fill} />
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
      <div className="w-full" style={{ height, background: EMPTY }} aria-hidden />
      <div className="mt-1.5 text-[14px] text-soft">none recorded</div>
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
            {drawn.map((p, i) => <Bar key={p.key} dataKey={p.key} name={p.label} stackId="a" barSize={height} fill={p.hatch ? `url(#${id}-${p.key})` : p.color} shape={<Seg i={i} vals={vals} hollow={p.hollow} />} isAnimationActive={false} />)}
          </BarChart>
        </ChartContainer>
      </div>
      {legend !== "none" && (
        <ul className={`mt-1.5 flex text-[14px] text-soft ${legend === "column" ? "flex-col gap-1" : "flex-wrap gap-x-3 gap-y-1"}`}>
          {parts.map((p) => (
            <li key={p.key} className="flex min-w-0 items-center gap-1.5">
              {p.glyph ? <span aria-hidden className="inline-block w-3 shrink-0 text-center" style={p.hatch ? { background: swatch(p), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } : { color: p.color }}>{p.glyph}</span> : <i aria-hidden className="size-2 shrink-0" style={{ background: swatch(p) }} />}
              <span className="min-w-0"><b className="num font-medium text-ink">{n(p.value)}</b> {p.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Agreement for one comparable check: match in series-1, differ in soft ink, exact counts in the legend
 *  ("95 match · 2 differ"). Never a ring or a gauge; a check that is not comparable stays text. */
export function MatchBar({ match, total, unit, label }: { match: number; total: number; unit: string; label: string }) {
  return (
    <CompositionBar unit={unit} ariaLabel={`${label}: ${n(match)} of ${n(total)} ${unit} match, ${n(total - match)} differ`} parts={[
      { key: "match", label: "match", value: match, color: "var(--series-1)" },
      { key: "differ", label: "differ", value: total - match, color: "var(--soft)" },
    ]} />
  )
}

/** A date on an existing time chart, as its YYYY-MM-DD category key. */
export type DateRef = { x1: string; label: string }
const REF = { stroke: "var(--soft)", strokeWidth: 1, strokeDasharray: "3 3" }
/** Just above the plot, so it never covers a bar (a chart with date marks keeps a 20px top margin), on whichever side
 *  of the mark has more room. */
function RefLabel({ viewBox, text }: { viewBox?: { x: number; y: number; width: number; height: number }; text: string }) {
  const plot = usePlotArea()
  if (!viewBox) return null
  const left = !!plot && viewBox.x + viewBox.width / 2 > plot.x + plot.width / 2
  return (
    <text x={left ? viewBox.x + viewBox.width - 4 : viewBox.x + 4} y={viewBox.y - 6} textAnchor={left ? "end" : "start"} fontFamily="B612" fontSize={14} fill="var(--soft)" stroke="var(--sheet)" strokeWidth={3} paintOrder="stroke">{text}</text>
  )
}
/** One style for every date marker: a dashed line at the start of the day with its label above the plot. Uses the
 *  chart's own x axis; a date outside it is not drawn. */
export const dateRef = (r: DateRef) => <ReferenceLine key={r.x1} x={r.x1} position="start" {...REF} label={<RefLabel text={r.label} />} />

/** A cumulative count as a step area sparkline: one hidden axis, a tooltip per day, the end value printed. */
export function CumulativeStep({ points, label, height = 48 }: { points: { date: string; value: number }[]; label: string; height?: number }) {
  const end = points.at(-1)?.value ?? 0
  return (
    <div className="min-w-0">
      <ChartContainer config={{ value: { label, color: "var(--series-1)" } }} className="aspect-auto w-full" style={{ height }} initialDimension={{ width: 320, height }}>
        <AreaChart data={points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <XAxis dataKey="date" hide />
          <ChartTooltip isAnimationActive={false} cursor={false} content={<ChartTooltipContent labelFormatter={(v) => fmtDay(String(v), true)} formatter={(v) => <Row color="var(--series-1)" name={label} value={`${n(Number(v))} of today's ${n(end)}`} />} />} />
          <Area dataKey="value" type="step" stroke="var(--color-value)" strokeWidth={1.5} fill="var(--color-value)" fillOpacity={0.12} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
      <div className="mt-1 text-[14px] text-soft"><b className="num font-medium text-ink">{n(end)}</b> {label}</div>
    </div>
  )
}
