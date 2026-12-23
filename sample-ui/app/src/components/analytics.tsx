import { useEffect, useRef, useState } from "react"
import { CaretDown, CaretUp, CaretUpDown } from "@phosphor-icons/react"
import { MLink, press } from "@/components/motion"
import { Why } from "@/components/kpi"
import { EMPTY, Info, TapTip } from "@/components/viz"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { n, type Source } from "@/lib/data"
import type { Sort } from "@/lib/sort"

/* The pieces every page shares: figures printed on the surface, a part of a page with its controls, a switch,
   filter keys, a meter in a groove, day bars that answer the pointer, sortable column heads and a block axis.
   The house rules hold in all of them: a reading that was not taken is hatched and says "unavailable", never 0;
   nothing is coloured as better or worse; nothing loops or counts up; every colour is a theme token. */

/** The fill of a track whose reading was not taken. */
export const HATCH = "repeating-linear-gradient(135deg, var(--soft) 0 2px, transparent 2px 7px)"
export const NA = <span className="text-soft">unavailable</span>

/* ── figures ─────────────────────────────────────────────────────────────────────────────────────────────── */

export type Figure = {
  label: string
  /** null: the reading was not taken */
  value: React.ReactNode | null
  unit?: string
  sub?: React.ReactNode
  /** why a null value is null, in place of the sub line */
  why?: string
  tip?: string
  source?: Source
  to?: string
  /** a small drawing under the figure */
  viz?: React.ReactNode
}
/** Figures printed in a row on the surface: name, number, one line, and a drawing where there is one. Space sets
 *  them apart; nothing is boxed or ruled. */
export function Figures({ cells, className = "" }: { cells: Figure[]; className?: string }) {
  return (
    <dl className={`lk-figures ${className}`}>
      {cells.map((c) => {
        const figure = c.value == null
          ? <><span className="mt-2 block h-2.5 w-full max-w-40 rounded-[3px]" style={{ background: HATCH }} aria-hidden /><small>{NA}</small></>
          : <b className="num">{c.value}{c.unit && <i>{c.unit}</i>}</b>
        return (
          <div key={c.label} className="lk-figure">
            <dt className="lk-figure-name"><span>{c.label}</span>{c.tip && <Why label={c.label} tip={c.tip} source={c.source} />}</dt>
            <dd>
              {c.to && c.value != null ? <MLink to={c.to} {...press} className="lk-figure-link">{figure}</MLink> : figure}
              {(c.value == null ? c.why : c.sub) && <small>{c.value == null ? c.why : c.sub}</small>}
              {c.viz && c.value != null && <div className="pt-3">{c.viz}</div>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/* ── panel ───────────────────────────────────────────────────────────────────────────────────────────────── */

type IconType = React.ComponentType<{ size?: number; weight?: "light"; className?: string; "aria-hidden"?: boolean }>

/** One titled part of a page: its name printed on the paint with the rule behind a "?" and its controls at the
 *  right, and what is read lying under it on paper. */
export function Panel({ title, icon: _icon, info, controls, id, className = "", children }: { title: string; icon?: IconType; info?: React.ReactNode; controls?: React.ReactNode; id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-label={title} className={`lk-panel ${className}`}>
      <header><h2>{title}{info && <Info label={title}>{info}</Info>}</h2>{controls && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">{controls}</div>}</header>
      <div className="lk-paper">{children}</div>
    </section>
  )
}

/** A view or range switch: one choice at a time, arrow keys move between them. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return (
    <ToggleGroup type="single" aria-label={label} value={value} onValueChange={(v) => v && onChange(v as T)}>
      {options.map(([k, l]) => <ToggleGroupItem key={k} value={k}>{l}</ToggleGroupItem>)}
    </ToggleGroup>
  )
}

/** Filters: each a key with its count that stays down while it is on. */
export function Chips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly { key: T; label: string; count?: number | null; swatch?: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-2.5 gap-y-3">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)} className="lk-key" data-size="small">
          {o.swatch && <i aria-hidden className="size-3 shrink-0 rounded-[2px]" style={{ background: o.swatch }} />}
          {o.label}{o.count != null && <span className="num font-normal">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

/* ── meters and bars ─────────────────────────────────────────────────────────────────────────────────────── */

export type Mark = { at: number; label: string }
/** A share of 100 on a hairline track, with the figure printed beside its label. A null share is a hatched track
 *  and the word; marks are settings or references the reading sits against, each named under the track. */
export function Meter({ label, pct, value, color = "var(--series-1)", marks = [], tip }: { label: string; pct: number | null | undefined; value?: React.ReactNode; color?: string; marks?: Mark[]; tip?: React.ReactNode }) {
  const p = pct == null ? null : Math.max(0, Math.min(100, pct))
  // a share too small for one decimal is not printed as 0.0%
  const pc = p == null ? "unavailable" : `${p.toFixed(p > 0 && p < 0.1 ? 2 : 1)}%`
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 text-[15px]">
        <span className="flex items-center gap-1 text-soft">{label}{tip && <Info label={label}>{tip}</Info>}</span>
        {p == null ? NA : <span className="num text-ink">{value ?? pc}</span>}
      </div>
      <div className="relative mt-2 h-3 w-full rounded-[3px]" style={{ background: p == null ? HATCH : EMPTY, boxShadow: p == null ? undefined : "var(--well-in)" }} role="img" aria-label={`${label}: ${typeof value === "string" && p != null ? value : pc}${marks.map((m) => `, ${m.label} at ${m.at}%`).join("")}`}>
        {p != null && <div className="h-full rounded-[3px]" style={{ width: `${p}%`, background: color, minWidth: p > 0 ? 3 : 0 }} />}
        {p != null && marks.map((m) => <i key={m.label} className="absolute -top-1.5 h-6 w-[3px] -translate-x-1/2 rounded-[2px] bg-ink" style={{ left: `${Math.max(0, Math.min(100, m.at))}%` }} />)}
      </div>
      {p != null && marks.length > 0 && <div className="mt-2 flex flex-wrap gap-x-4 text-[14px] text-soft">{marks.map((m) => <span key={m.label}><i aria-hidden className="mr-1.5 inline-block h-3 w-[3px] rounded-[2px] bg-ink align-middle" />{m.label} {+m.at.toFixed(1)}%</span>)}</div>}
    </div>
  )
}

/** Rows of one measure on one shared scale, in the order given: a name, a bar, the figure. A row may carry a tooltip
 *  and a null value is a hatched track. Never sorted here: the caller's order is the order. */
export function RowBars({ rows, format, color = "var(--series-1)", none = NA }: { rows: { key: string; label: React.ReactNode; value: number | null; tip?: React.ReactNode; color?: string; emphasis?: boolean }[]; format: (v: number) => React.ReactNode; color?: string; /** what a null value reads as */ none?: React.ReactNode }) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0))
  return (
    <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,min(38%,240px))_1fr_auto]">
      {rows.map((r) => {
        const body = (
          <div tabIndex={r.tip ? 0 : undefined} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-[3px] py-1.5 text-[16px] transition-colors hover:bg-secondary sm:col-span-full sm:grid-cols-subgrid">
            <span className={`order-1 min-w-0 leading-snug [overflow-wrap:anywhere] ${r.emphasis ? "font-medium text-ink" : "text-ink"}`}>{r.label}</span>
            <span className="order-3 col-span-2 h-3 rounded-[2px] sm:order-2 sm:col-span-1" style={{ background: r.value == null ? HATCH : EMPTY }}>
              {r.value != null && <span className="block h-full rounded-[2px]" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value > 0 ? 3 : 0, background: r.color ?? color }} />}
            </span>
            <span className="num order-2 text-right sm:order-3">{r.value == null ? none : format(r.value)}</span>
          </div>
        )
        return <li key={r.key} className="sm:col-span-full sm:grid sm:grid-cols-subgrid">{r.tip ? <TapTip tip={r.tip}>{body}</TapTip> : body}</li>
      })}
    </ul>
  )
}

/** A run of counts as bars that answer a mouse or a finger: the bar under it is ringed and its own label and count are
 *  printed above the run. Screen readers get the whole run in the label; `keys` makes it a tab stop walked with the
 *  arrows, for a run that stands alone rather than one per row. Null: the run was not read. */
export function DayBars({ values, labels, unit = "messages", height = 30, color = "var(--series-1)", partialLast = false, keys = false, className = "" }: { values: number[] | null; labels?: string[]; unit?: string; height?: number; color?: string; partialLast?: boolean; keys?: boolean; className?: string }) {
  const [at, setAt] = useState<number | null>(null)
  const run = useRef<HTMLSpanElement>(null)
  // a finger leaves its readout standing; a press anywhere else puts it away
  useEffect(() => {
    if (at === null) return
    const away = (e: PointerEvent) => { if (!run.current?.contains(e.target as Node)) setAt(null) }
    document.addEventListener("pointerdown", away)
    return () => document.removeEventListener("pointerdown", away)
  }, [at])
  if (!values) return <span className={`block ${className}`}><span className="block h-2.5 w-full rounded-[3px]" style={{ background: HATCH }} aria-hidden /><span className="text-[14px] text-soft">unavailable</span></span>
  const peak = Math.max(1, ...values)
  const name = (i: number) => labels?.[i] ?? `day ${i + 1}`
  const last = values.length - 1
  const read = (i: number) => `${name(i)} · ${n(values[i])}${partialLast && i === last ? " · partial" : ""}`
  const pick = (e: React.PointerEvent) => { const b = run.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.floor(((e.clientX - b.left) / b.width) * values.length)))) }
  const walk = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: Math.max(0, (at ?? values.length) - 1), ArrowRight: Math.min(last, (at ?? -1) + 1), Home: 0, End: last, Escape: null }[e.key]
    if (to !== undefined) { e.preventDefault(); setAt(to) }
  }
  const all = `${unit}, oldest first${partialLast ? ", last one partial" : ""}: ${values.map((v, i) => `${name(i)} ${v}`).join(", ")}`
  return (
    <span ref={run} className={`relative block touch-pan-y ${className}`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null) }}>
      {/* starts at its bar, or as far right as it still ends inside the run (its own width in ch, plus padding) */}
      {at != null && <span className="lk-tip pointer-events-none absolute bottom-full z-30 mb-2 whitespace-nowrap !px-2.5 !py-1" style={{ left: `min(${(at / values.length) * 100}%, calc(100% - ${read(at).length}ch - 14px))` }}>{read(at)}</span>}
      <span role="img" aria-label={all} {...(keys && { tabIndex: 0, onKeyDown: walk, onBlur: () => setAt(null) })} className="flex items-end" style={{ height, gap: `min(2px, ${25 / values.length}%)` }}>
        {/* the partly covered last one is hollow */}
        {values.map((v, i) => <i key={i} className="flex-1 rounded-t-[2px]" style={{ height: v ? `max(3px, ${(v / peak) * 100}%)` : 2, ...(v && partialLast && i === last ? { boxShadow: `inset 0 0 0 2px ${color}` } : { background: at === i ? "var(--lead)" : v ? color : "var(--cut)" }) }} />)}
      </span>
    </span>
  )
}

/* ── sorting ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** A column head that sorts (state and ordering live in lib/sort). Used inside a `th` or a grid head cell; `aria-sort` belongs on the cell around it. */
export function SortButton<K extends string>({ k, sort, toggle, children, className = "" }: { k: K; sort: Sort<K>; toggle: (k: K) => void; children: React.ReactNode; className?: string }) {
  const on = sort?.key === k
  const Icon = !on ? CaretUpDown : sort.dir === "asc" ? CaretUp : CaretDown
  return (
    <button type="button" onClick={() => toggle(k)} className={`inline-flex items-center gap-1 text-left hover:text-ink ${on ? "text-ink" : ""} ${className}`}>
      {children}<Icon size={12} weight="light" aria-hidden /><span className="sr-only">{on ? (sort.dir === "asc" ? ", sorted ascending" : ", sorted descending") : ", not sorted"}</span>
    </button>
  )
}

/* ── block axis ──────────────────────────────────────────────────────────────────────────────────────────── */

export type AxisPoint = { key: string; at: number; label: string; detail?: string; tone?: "bone" | "signal" | "proof" | "context" | "muted" }
const TONE = { bone: "var(--ink)", signal: "var(--critical)", proof: "var(--proof)", context: "var(--context)", muted: "var(--cut)" }

/** Points on one axis of block numbers, left to right. Each point is a button: hover or focus reads it out under the
 *  axis, click selects it. `fill` inks the stretch between two block numbers (time already elapsed, say). Points that
 *  share a place stack upward so each stays reachable. */
export function BlockAxis({ points, fill, selected, onSelect, format, label }: { points: AxisPoint[]; fill?: { from: number; to: number }; selected?: string | null; onSelect?: (key: string | null) => void; format: (at: number) => string; label: string }) {
  const [hover, setHover] = useState<string | null>(null)
  if (!points.length) return null
  const lo = Math.min(...points.map((p) => p.at)), hi = Math.max(...points.map((p) => p.at))
  const x = (at: number) => (hi === lo ? 50 : ((at - lo) / (hi - lo)) * 100)
  const seen = new Map<number, number>()
  const placed = points.map((p) => { const slot = Math.round(x(p.at)); const k = seen.get(slot) ?? 0; seen.set(slot, k + 1); return { ...p, x: x(p.at), level: k } })
  const levels = Math.max(...placed.map((p) => p.level)) + 1
  const shown = placed.find((p) => p.key === (hover ?? selected))
  return (
    <div>
      <div role="group" aria-label={label} className="relative mx-2" style={{ height: 26 + levels * 14 }} onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 bottom-[8px] h-[5px] rounded-[3px] bg-cut" />
        {fill && <div className="absolute bottom-[8px] h-[5px] rounded-[3px] bg-ink" style={{ left: `${x(Math.max(lo, fill.from))}%`, width: `${Math.max(0, x(Math.min(hi, fill.to)) - x(Math.max(lo, fill.from)))}%` }} />}
        {placed.map((p) => {
          const on = selected === p.key
          return (
            <button key={p.key} type="button" aria-pressed={onSelect ? on : undefined} aria-label={`${p.label}, ${format(p.at)}${p.detail ? `, ${p.detail}` : ""}`}
              onMouseEnter={() => setHover(p.key)} onFocus={() => setHover(p.key)} onBlur={() => setHover(null)} onClick={() => onSelect?.(on ? null : p.key)}
              className="absolute grid size-6 -translate-x-1/2 cursor-pointer place-items-center" style={{ left: `${p.x}%`, bottom: p.level * 14 - 1 }}>
              <i className="block rounded-full" style={{ width: on || hover === p.key ? 18 : 13, height: on || hover === p.key ? 18 : 13, background: on ? "var(--lead)" : TONE[p.tone ?? "bone"], boxShadow: "0 2px 2px rgb(var(--drop) / .4)" }} />
            </button>
          )
        })}
      </div>
      <div className="mx-2 mt-1 flex justify-between text-[14px] text-soft"><span>{format(lo)}</span>{hi !== lo && <span>{format(hi)}</span>}</div>
      <div className="mt-1 min-h-[44px] text-[15px]" aria-live="polite">
        {shown ? <><span>{shown.label}</span><span className="text-soft"> · {format(shown.at)}</span>{shown.detail && <div className="text-soft">{shown.detail}</div>}</> : <div className="mx-2 flex justify-between gap-2 text-soft">
          <span>{placed.find(p => p.at === lo)?.label}</span>{lo !== hi && <span className="text-right">{placed.find(p => p.at === hi)?.label}</span>}
        </div>}
      </div>
    </div>
  )
}

/* ── flow ────────────────────────────────────────────────────────────────────────────────────────────────── */

export type FlowNode = { col: "left" | "mid" | "right"; key: string }
type FlowProps = {
  left: { key: string; label: string; value: number }[]
  /** each belongs to one left node and may point at several right nodes */
  mid: { key: string; label: string; value: number; left: string; right: string[] }[]
  right: { key: string; label: string }[]
  /** the exact figures and links for the node under the pointer or focus, printed under the drawing */
  readout: (node: FlowNode) => React.ReactNode
  label: string
  idle: React.ReactNode
}
const W = 900, BAR = 8
/** Where an amount went, left to right. Left and middle nodes are as tall as their amounts and joined by ribbons of
 *  the same thickness. Links to the right column carry no amount, so they are thin dashed lines in the context
 *  colour, all alike. Pointing at or focusing a node inks what it connects to and fades the rest; a click holds it. */
export function Flow({ left, mid, right, readout, label, idle }: FlowProps) {
  const [hover, setHover] = useState<FlowNode | null>(null)
  const [held, setHeld] = useState<FlowNode | null>(null)
  const active = hover ?? held
  const total = left.reduce((a, l) => a + l.value, 0)
  if (!total) return <div className="text-soft">{idle} · no amount is recorded, so there is nothing to draw to scale</div>
  const order = left.flatMap((l) => mid.filter((m) => m.left === l.key))
  const gapL = 14, gapM = 8
  const H = Math.max(200, order.length * 26, right.length * 22)
  const scale = Math.min((H - gapL * (left.length - 1)) / total, (H - gapM * (order.length - 1)) / total)
  const h = (v: number) => Math.max(2, v * scale)
  const xM = right.length ? 430 : W - BAR - 220, xR = W - BAR
  // every node's place, top to bottom; a ribbon leaves its left node below the ribbons before it
  // a node keeps at least a label's height of room, so small amounts do not print over each other
  const before = (list: { value: number }[], i: number, gap: number) => list.slice(0, i).reduce((a, x) => a + Math.max(h(x.value), 12) + gap, 0)
  const th = (v: number) => Math.max(1.5, v * scale)
  const L = new Map(left.map((l, i) => [l.key, { y: before(left, i, gapL), h: h(l.value) }]))
  const M = order.map((m, i) => ({
    ...m, y: before(order, i, gapM), h: h(m.value), th: th(m.value),
    from: L.get(m.left)!.y + order.slice(0, i).filter((x) => x.left === m.left).reduce((a, x) => a + th(x.value), 0),
  }))
  // the drawing is as tall as its tallest column really is
  const extent = Math.max(before(left, left.length, gapL) - gapL, before(order, order.length, gapM) - gapM, right.length * 22)
  const R = new Map(right.map((r, i) => [r.key, ((i + 0.5) * extent) / right.length]))
  const touches = (m: (typeof M)[number], n: FlowNode) => (n.col === "left" ? m.left === n.key : n.col === "mid" ? m.key === n.key : m.right.includes(n.key))
  const lit = (n: FlowNode) => !active || (active.col === n.col ? active.key === n.key : M.some((m) => touches(m, n) && touches(m, active)))
  const same = (n: FlowNode) => held?.col === n.col && held.key === n.key
  const node = (n: FlowNode, name: string) => ({
    tabIndex: 0, role: "button", "aria-label": name, "aria-pressed": same(n),
    onMouseEnter: () => setHover(n), onMouseLeave: () => setHover(null), onFocus: () => setHover(n), onBlur: () => setHover(null),
    onClick: () => setHeld(same(n) ? null : n),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setHeld(same(n) ? null : n) } },
    style: { cursor: "pointer", opacity: lit(n) ? 1 : 0.18, transition: "opacity 150ms" },
  })
  const text = { fontFamily: "B612", fontSize: 14, fill: "var(--ink)", stroke: "var(--sheet)", strokeWidth: 3, paintOrder: "stroke" as const, dominantBaseline: "middle" as const }
  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 -8 ${W} ${extent + 16}`} className="block w-full min-w-[640px]" role="group" aria-label={label}>
          {M.map((m) => {
            const x0 = BAR, mx = (x0 + xM) / 2
            return <path key={`r-${m.key}`} d={`M${x0},${m.from} C${mx},${m.from} ${mx},${m.y} ${xM},${m.y} L${xM},${m.y + m.th} C${mx},${m.y + m.th} ${mx},${m.from + m.th} ${x0},${m.from + m.th} Z`} fill="var(--series-1)" style={{ opacity: active ? (lit({ col: "mid", key: m.key }) ? 0.75 : 0.08) : 0.4, transition: "opacity 150ms" }} />
          })}
          {M.flatMap((m) => m.right.map((r) => <line key={`d-${m.key}-${r}`} x1={xM + BAR} y1={m.y + m.h / 2} x2={xR} y2={R.get(r)} stroke="var(--context)" strokeWidth={1} strokeDasharray="4 3" style={{ opacity: active ? (lit({ col: "mid", key: m.key }) && lit({ col: "right", key: r }) ? 1 : 0.12) : 0.7, transition: "opacity 150ms" }} />))}
          {left.map((l) => { const p = L.get(l.key)!; return <g key={l.key} {...node({ col: "left", key: l.key }, l.label)}><rect x={0} y={p.y} width={BAR} height={p.h} fill="var(--ink)" /><text x={BAR + 8} y={p.y + Math.min(p.h / 2, 10)} {...text}>{l.label}</text></g> })}
          {M.map((m) => <g key={m.key} {...node({ col: "mid", key: m.key }, m.label)}><rect x={xM} y={m.y} width={BAR} height={m.h} fill="var(--ink)" /><text x={xM + BAR + 8} y={m.y + m.h / 2} {...text}>{m.label}</text></g>)}
          {right.map((r) => { const at = R.get(r.key)!; return <g key={r.key} {...node({ col: "right", key: r.key }, r.label)}><rect x={xR} y={at - 4} width={BAR} height={8} fill="none" stroke="var(--context)" strokeWidth={1.5} /><text x={xR - 8} y={at} textAnchor="end" {...text}>{r.label}</text></g> })}
        </svg>
      </div>
      <div className="mt-3 min-h-[44px] text-[15px]" aria-live="polite">{active ? readout(active) : <span className="text-soft">{idle}</span>}</div>
    </div>
  )
}
