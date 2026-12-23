import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { Num } from "@/components/live"
import { amount } from "@/components/vara"
import { n } from "@/lib/data"

/** The width of a box on the page, kept up to date. */
export function useBoxWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const seen = new ResizeObserver(([e]) => setW(e.contentRect.width))
    seen.observe(box)
    return () => seen.disconnect()
  }, [])
  return [ref, w] as const
}

/** A number beside an axis, short: 750, 20,000, 400M. */
const mark = (v: number) => (v >= 1e9 ? `${+(v / 1e9).toPrecision(3)}B` : v >= 1e6 ? `${+(v / 1e6).toPrecision(3)}M` : n(v))
/** Round steps for an axis of whole numbers, five at most: 0, 250, 500, 750. */
export function steps(most: number, parts = 5) {
  const m = Math.max(most, 1), p = 10 ** Math.floor(Math.log10(m / parts)), step = [1, 2, 2.5, 5, 10, 20].map((x) => x * p).find((s) => Number.isInteger(s) && m / s <= parts) ?? 1
  return Array.from({ length: Math.ceil(m / step) + 1 }, (_, i) => i * step)
}

const colour = (c: string) => ({ "--c": c }) as CSSProperties

export interface Series { name: string; color?: string }
export interface Column {
  /** the whole stretch in words, for the tooltip and the table: "Tuesday 9 December" */
  label: string
  /** the short name under the axis, where there is room for one */
  tick?: string
  /** a number for each series, lowest first; null when nobody read the stretch, which is hatched and never a zero */
  values: number[] | null
  /** the stretch is not a whole one, and why: "so far". Drawn paler. */
  partial?: string
  /** where the stretch begins and ends in words, when it is not one day: they name a run of columns */
  ends?: readonly [string, string]
  /** further figures for the tooltip and the table */
  more?: readonly (readonly [name: string, value: ReactNode])[]
}

let shownHow = false // the hint in the tooltip goes once somebody has pressed or dragged

/** Counts over time as columns, one or more parts to a column. A press picks one, a drag picks a run and adds it up, a part's name turns it off and on. Arrow keys do the same (with Shift for a run); "Table" shows the numbers as rows. */
export function Columns({ cols, series, label, h = 240, part = "Incomplete", link, each }: { cols: Column[]; series: Series[]; label: string; h?: number; /** what the outlined column is */ part?: string; /** what a press or a drag opens */ link?: (from: number, to: number) => void; /** the counts can't be added up, so a run shows its average: "a day" */ each?: string }) {
  const [at, setAt] = useState(-1), [held, setHeld] = useState<readonly [number, number] | null>(null), [off, setOff] = useState<readonly number[]>([]), [table, setTable] = useState(false), [box, w] = useBoxWidth(), id = useId(), from = useRef(-1), dragged = useRef(false)
  const run = held && held[1] < cols.length ? held : null, kept = series.map((_, i) => i).filter((i) => !off.includes(i))
  const sum = (c: Column) => (c.values ?? []).reduce((a, v, i) => (off.includes(i) ? a : a + v), 0), lines = steps(Math.max(0, ...cols.map(sum)), h < 160 ? 3 : 5), top = lines.at(-1)!, slot = w / cols.length
  const paint = series.map((s, i) => s.color ?? `var(--series-${i + 1})`), c = cols[at], first = cols.find((x) => x.values)
  const named = cols.flatMap((x, i) => (x.tick ? [[x.tick, i] as const] : [])), every = Math.max(1, Math.ceil(64 / Math.max(1, w / Math.max(1, named.length))))
  // the first label starts at the axis, one at the edge ends there, the others stand under their column; one that would touch the last one kept is left out, and the first gives way to the second
  const wide = (t: string) => t.length * 8, left = ([t, i]: readonly [string, number]) => { const x = (i + .5) * slot; return !i ? 0 : x > w - 30 ? w - wide(t) : x - wide(t) / 2 }, even = named.filter((_, k) => k % every === 0)
  const ticks = even.filter((x, k) => k || even.length < 2 || left(even[1]!) >= left(x) + wide(x[0]) + 12).reduce<(readonly [string, number])[]>((kept, x) => { const last = kept.at(-1); return last && left(x) < left(last) + wide(last[0]) + 12 ? kept : [...kept, x] }, [])
  const under = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(cols.length - 1, Math.floor((e.clientX - r.left) / r.width * cols.length))) }
  const press = (a: number, b: number) => { shownHow = true; if (link) { setHeld(null); link(a, b) } else setHeld(run && run[0] === a && run[1] === b && a === b ? null : [a, b]) }
  const move = (e: React.PointerEvent) => { const i = under(e); setAt(i); if (from.current >= 0 && (dragged.current ||= i !== from.current)) setHeld([Math.min(i, from.current), Math.max(i, from.current)]) }
  const lift = () => { const a = from.current; from.current = -1; if (a < 0 || !dragged.current) return; const b = at; press(Math.min(a, b), Math.max(a, b)) }
  const key = (e: React.KeyboardEvent) => {
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? (at < 0 ? cols.length - 1 : at - 1) : e.key === "Home" ? 0 : e.key === "End" ? cols.length - 1 : null
    if (e.key === "Escape") { setAt(-1); setHeld(null) }
    if (e.key === "Enter" && at >= 0) press(...(e.shiftKey || (run && at >= run[0] && at <= run[1] && run[0] !== run[1]) ? run ?? [at, at] as const : [at, at] as const))
    if (to === null) return
    e.preventDefault(); const i = Math.max(0, Math.min(cols.length - 1, to)); setAt(i)
    if (e.shiftKey) { if (!run) from.current = Math.max(0, at); const a = from.current < 0 ? run![0] === at ? run![1] : run![0] : from.current; setHeld([Math.min(a, i), Math.max(a, i)]); from.current = -1 }
  }
  const rows = (x: Column): (readonly [string, ReactNode])[] => [...series.map((s, i) => [s.name, n(x.values![i])] as const), ...(kept.length > 1 ? [["Together", n(sum(x))] as const] : []), ...(x.more ?? [])]
  const middle = (at + .5) * slot, right = middle > w / 2, whole = (x: Column) => `${x.label}${x.partial ? `, ${x.partial}` : ""}`
  const picked = run ? cols.slice(run[0], run[1] + 1) : cols, read = picked.filter((x) => x.values), total = (i: number) => { const all = read.reduce((a, x) => a + x.values![i], 0); return each ? `${n(Math.round(all / Math.max(1, read.length)))} ${each}` : n(all) }
  const name = run && (run[0] === run[1] ? whole(picked[0]) : `${(picked[0].ends ?? [picked[0].label])[0]} to ${(picked.at(-1)!.ends ?? [, picked.at(-1)!.label])[1]}`)
  return (
    <div className="ch" style={{ "--h": `${h}px`, "--y": `${Math.max(2, mark(top).length) * 9 + 12}px` } as CSSProperties}>
      <div className="ch-key">
        {series.length > 1 ? series.map((s, i) => <button key={s.name} type="button" aria-pressed={!off.includes(i)} disabled={kept.length === 1 && kept[0] === i} onClick={() => setOff(off.includes(i) ? off.filter((x) => x !== i) : [...off, i])}><i style={colour(paint[i])} />{s.name}<b><Num>{total(i)}</Num></b></button>)
          : run && <span><i style={colour(paint[0])} />{series[0].name}<b><Num>{total(0)}</Num></b></span>}
        {run ? <span className="ch-run"><strong>{name}</strong><button type="button" className="lk-key" data-kind="quiet" data-size="small" onClick={() => setHeld(null)}>Clear</button></span>
          : cols.some((x) => x.partial && sum(x) > 0) && <span data-part><i style={colour(series.length > 1 ? "var(--soft)" : paint[0])} />{part}</span>}
        <button type="button" className="lk-key" data-kind="quiet" data-size="small" aria-pressed={table} aria-controls={id} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</button>
      </div>
      <div id={id}>
        {table ? (
          <div className="lk-scroll" style={{ maxHeight: h + 28, overflowY: "auto" }}>
            <table className="lk-table" data-keep aria-label={label}>
              <thead><tr><th scope="col">Time</th>{first && rows(first).map(([name]) => <th key={name} scope="col" data-num>{name}</th>)}</tr></thead>
              <tbody>{picked.map((x) => <tr key={x.label}><td>{whole(x)}</td>{x.values ? rows(x).map(([name, v]) => <td key={name} data-num>{amount(v)}</td>) : <td data-num colSpan={9}>Not read</td>}</tr>).reverse()}</tbody>
            </table>
          </div>
        ) : <>
          <div className="ch-plot" ref={box}>
            {lines.map((v) => <div key={v} className="ch-line" style={{ bottom: `${v / top * 100}%` }}><span data-tip={v >= 1e6 ? n(v) : undefined}>{mark(v)}</span></div>)}
            <div className="ch-cols" data-thin={slot < 6 || undefined} data-held={run ? "" : undefined} data-at={at >= 0 || undefined} role="group" tabIndex={0} aria-label={`${label}. Arrow keys step through the ${cols.length} columns, with Shift they pick a run.`}
              onKeyDown={key} onPointerDown={(e) => { setAt(under(e)); dragged.current = false; if (e.pointerType === "mouse" && e.button === 0) { from.current = under(e); e.currentTarget.setPointerCapture(e.pointerId) } }} onPointerMove={move} onPointerUp={lift} onPointerCancel={() => { from.current = -1 }}
              onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(-1) }} onBlur={() => setAt(-1)} onClick={() => { if (!dragged.current && at >= 0) press(at, at) }}>
              {cols.map((x, i) => <i key={i} data-on={i === at || undefined} data-in={(run && i >= run[0] && i <= run[1]) || undefined} data-part={x.partial ? "" : undefined} data-none={x.values === null || undefined}>
                {x.values?.map((v, k) => [v, k] as const).reverse().map(([v, k]) => v > 0 && !off.includes(k) && <b key={k} style={{ ...colour(paint[k]), height: `max(2px, calc(${v / top * 100}% - ${k ? 2 : 0}px))` }} />)}
              </i>)}
            </div>
            {c && <div className="ch-tip" aria-hidden style={right ? { right: w - middle + slot / 2 + 6 } : { left: middle + slot / 2 + 6 }}>
              <strong>{whole(c)}</strong>
              {c.values ? rows(c).map(([name, v], i) => <span key={name}>{i < series.length && series.length > 1 && <i style={colour(paint[i])} />}{name}<b>{amount(v)}</b></span>) : <span>Not read</span>}
              {!shownHow && cols.length > 2 && <em>{link ? "Press or drag to list them" : each ? "Drag for an average" : "Drag to add up"}</em>}
            </div>}
          </div>
          <div className="ch-x" aria-hidden>{ticks.map(([t, i]) => { const x = (i + .5) * slot, end = x > w - 30; return <span key={i} data-first={!i || undefined} data-end={end || undefined} style={{ left: end ? w : i ? x : 0 }}>{t}</span> })}</div>
          <p className="sr-only" aria-live="polite">{run && run[0] !== run[1] ? `${name}: ${kept.map((i) => `${series[i].name} ${total(i)}`).join(", ")}` : c && `${whole(c)}: ${c.values ? rows(c).map(([name, v]) => `${name} ${v}`).join(", ") : "not read"}`}</p>
        </>}
      </div>
    </div>
  )
}

export interface Point { label: string; tick?: string; v: number; more?: Column["more"] }
/** One value over time as a line. Its axis starts near the lowest value, not at zero. The pointer reads any point, a drag compares two; arrow keys do the same, with Shift for a stretch. */
export function Line({ points, label, name, say, h = 260 }: { points: Point[]; label: string; /** of the value, in the table */ name: string; /** the value in words */ say: (v: number) => string; h?: number }) {
  const [box, w] = useBoxWidth(), [at, setAt] = useState(-1), [held, setHeld] = useState<readonly [number, number] | null>(null), [table, setTable] = useState(false), from = useRef(-1), id = useId(), last = points.length - 1
  const vs = points.map((p) => p.v), low = Math.min(...vs), high = Math.max(...vs), rough = (high - low || high || 1) / 4, ten = 10 ** Math.floor(Math.log10(rough)), step = ([1, 2, 2.5, 5, 10].find((x) => x * ten >= rough) ?? 10) * ten, foot = Math.floor(low / step), lines = Array.from({ length: Math.ceil(high / step) - foot + 1 }, (_, i) => (foot + i) * step), top = lines.at(-1)!, base = lines[0]
  const x = (i: number) => i / Math.max(1, last) * w, y = (v: number) => h - (v - base) / (top - base || 1) * h, path = (a: number, b: number) => points.slice(a, b + 1).map((p, i) => `${i ? "L" : "M"}${x(a + i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("")
  const run = held && held[1] <= last && held[0] !== held[1] ? held : null, p = points[at], change = run && (points[run[1]].v / points[run[0]].v - 1) * 100
  const named = points.flatMap((q, i) => (q.tick ? [[q.tick, i] as const] : [])), every = Math.max(1, Math.ceil(72 / Math.max(1, w / Math.max(1, named.length)))), ticks = named.filter((_, i) => i % every === 0)
  const under = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(last, Math.round((e.clientX - r.left) / r.width * last))) }, stretch = (a: number, b: number) => setHeld([Math.min(a, b), Math.max(a, b)])
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { setAt(-1); setHeld(null) }
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? (at < 0 ? last : at - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null
    if (to === null) return
    e.preventDefault(); const i = Math.max(0, Math.min(last, to)); if (e.shiftKey) { if (from.current < 0) from.current = Math.max(0, at); stretch(from.current, i) } else from.current = -1
    setAt(i)
  }
  return <div className="ch" style={{ "--h": `${h}px`, "--y": `${Math.max(...lines.map((v) => say(v).length)) * 8 + 12}px` } as CSSProperties}>
    <div className="ch-key">
      {run && <span className="ch-run"><strong>{points[run[0]].label} to {points[run[1]].label}</strong><b><Num>{`${Math.abs(change!).toFixed(1)}%`}</Num> {change! < 0 ? "down" : "up"}</b><button type="button" className="lk-key" data-kind="quiet" data-size="small" onClick={() => setHeld(null)}>Clear</button></span>}
      <button type="button" className="lk-key" data-kind="quiet" data-size="small" aria-pressed={table} aria-controls={id} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</button>
    </div>
    <div id={id}>{table ? <div className="lk-scroll" style={{ maxHeight: h + 28, overflowY: "auto" }}><table className="lk-table" data-keep aria-label={label}><thead><tr><th scope="col">Time</th><th scope="col" data-num>{name}</th></tr></thead><tbody>{points.map((q) => <tr key={q.label}><td>{q.label}</td><td data-num>{amount(say(q.v))}</td></tr>).reverse()}</tbody></table></div> : <>
      <div className="ch-plot" ref={box}>
        {lines.map((v) => <div key={v} className="ch-line" style={{ bottom: `${(v - base) / (top - base || 1) * 100}%` }}><span>{amount(say(v))}</span></div>)}
        <div className="ch-sea" role="group" tabIndex={0} aria-label={`${label}. Arrow keys step through the ${points.length} points, with Shift they compare two.`} onKeyDown={key} onBlur={() => setAt(-1)}
          onPointerDown={(e) => { setAt(under(e)); if (e.pointerType === "mouse" && e.button === 0) { from.current = under(e); setHeld(null); e.currentTarget.setPointerCapture(e.pointerId) } }} onPointerMove={(e) => { const i = under(e); setAt(i); if (e.buttons & 1 && from.current >= 0) stretch(from.current, i) }} onPointerUp={() => { from.current = -1; if (run) shownHow = true }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(-1) }}>
          {w > 0 && <svg width={w} height={h} aria-hidden><path d={path(0, last)} data-pale={run ? "" : undefined} />{run && <><path d={path(...run)} /><rect x={x(run[0])} y={h + 1} width={x(run[1]) - x(run[0])} height={4} /></>}{p && <line x1={x(at)} x2={x(at)} y1={0} y2={h} />}<circle cx={x(p ? at : last)} cy={y((p ?? points[last]).v)} r={5} /></svg>}
        </div>
        {p && <div className="ch-tip" aria-hidden style={x(at) > w / 2 ? { right: w - x(at) + 14 } : { left: x(at) + 14 }}><strong>{p.label}</strong><span>{name}<b>{amount(say(p.v))}</b></span>{p.more?.map(([k, v]) => <span key={k}>{k}<b>{amount(v)}</b></span>)}{!shownHow && <em>Drag to compare two days</em>}</div>}
      </div>
      <div className="ch-x" aria-hidden>{ticks.map(([t, i]) => <span key={i} data-first={x(i) < 24 || undefined} data-end={x(i) > w - 24 || undefined} style={{ left: x(i) > w - 24 ? w : x(i) < 24 ? 0 : x(i) }}>{t}</span>)}</div>
      <p className="sr-only" aria-live="polite">{run ? `${points[run[0]].label} to ${points[run[1]].label}: ${Math.abs(change!).toFixed(1)}% ${change! < 0 ? "down" : "up"}` : p && `${p.label}: ${say(p.v)}`}</p>
    </>}</div>
  </div>
}

const share = (p: number) => p > 0 && p < .1 ? "under 0.1%" : p > 99.9 && p < 100 ? "over 99.9%" : `${+p.toFixed(1)}%`

/** Name the scale, not the sum of the rows, when the longest bar sets the width. */
export function Meter({ value, most, of, whole = "the total", tip, need, color, children, width }: { value: number; most?: number; of?: number; whole?: string; /** instead of "12% of the whole" */ tip?: string; need?: number; color?: string; children?: ReactNode; width?: number }) {
  const total = of ?? most ?? value, percent = (v: number) => v / (total || 1) * 100
  return <span className="ch-meter" data-of={of !== undefined || undefined} data-tip={tip ?? (of ? `${share(percent(value))} of ${whole}${need === undefined ? "" : `\nNeeds ${share(percent(need))}`}` : undefined)}><i style={color ? colour(color) : undefined}>{value > 0 && <b style={{ width: `${Math.min(100, percent(value))}%` }} />}{need !== undefined && <u style={{ left: `calc(${Math.min(100, percent(need))}% - 1px)` }} />}</i>{children !== undefined && <span style={{ minWidth: width }}>{amount(children)}</span>}</span>
}

/** Each bar is one interval. A missing reading is different from a count of zero. */
export function Spark({ values, color, label = "Count" }: { values: (number | null)[]; color?: string; label?: string }) {
  const most = Math.max(1, ...values.map((v) => v ?? 0))
  return <span className="ch-spark" aria-hidden data-tip={`${label}\nHighest: ${n(Math.max(0, ...values.map((v) => v ?? 0)))}\nLatest: ${values.at(-1) == null ? "not read" : n(values.at(-1)!)}`} style={color ? colour(color) : undefined}>{values.map((v, i) => <i key={i} data-none={!v || undefined} style={{ height: `${Math.max(8, (v ?? 0) / most * 100)}%` }} />)}</span>
}

export interface Bin { label: string; value: number | null; part?: number; note?: ReactNode }
/** Counts over equal stretches, with the share that failed on top. Older pages use this; new ones use Columns. */
export function Bars({ bins, label, h = 160 }: { bins: Bin[]; label: string; unit?: string; h?: number }) {
  const split = bins.some((b) => b.part)
  return <Columns label={label} h={h} series={split ? [{ name: "Others" }, { name: "Failed", color: "var(--critical)" }] : [{ name: "Count" }]}
    cols={bins.map((b) => ({ label: b.label, tick: b.label, values: b.value === null ? null : split ? [b.value - (b.part ?? 0), b.part ?? 0] : [b.value] }))} />
}
