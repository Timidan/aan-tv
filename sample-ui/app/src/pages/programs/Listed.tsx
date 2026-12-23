import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { CaretDown, CaretRight } from "@phosphor-icons/react"
import { Button, Paper, forRow, useOpened } from "@/look"
import { n } from "@/lib/data"

/** `by` is what the column sorts by, null for a row without a reading; `head` its name, also in the phone's list of orders. */
export interface Col<R> { k: string; head: string; tip?: string; cell: (row: R) => ReactNode; by?: (row: R) => number | string | null; num?: boolean; date?: boolean; wide?: boolean; width?: string; className?: string }

/** The order of a list, kept in the address so that a shared link shows the same rows on top. `also` is written with it. */
export function useOrder<R>(cols: Col<R>[], first: string, key = "sort", also: Record<string, string> = {}) {
  const [params, setParams] = useSearchParams(), asked = cols.find((c) => c.by && c.k === params.get(key)), col = asked ?? cols.find((c) => c.k === first)!
  const usual = (c: Col<R>) => (c.num || c.date ? "desc" : "asc"), dir = asked && params.get("dir") ? (params.get("dir") === "asc" ? "asc" : "desc") : usual(col)
  const put = (k: string, d?: string) => setParams((q) => { for (const [x, v] of Object.entries({ ...also, [key]: k, dir: d ?? usual(cols.find((c) => c.k === k)!) })) q.set(x, v); return q }, { replace: true, preventScrollReset: true })
  const sort = (rows: readonly R[]) => { const up = dir === "asc" ? 1 : -1; return [...rows].sort((a, b) => { const x = col.by!(a), y = col.by!(b); return x === null || y === null ? Number(x === null) - Number(y === null) : (typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y)) * up }) }
  return { cols, k: col.k, dir, put, turn: () => put(col.k, dir === "asc" ? "desc" : "asc"), sort }
}
type Order<R> = ReturnType<typeof useOrder<R>>

/** Search in a filter row: typing asks a moment later. */
export function Find({ value, onFind, label, none = "Name or address", className = "" }: { value: string; onFind: (v: string) => void; label: string; none?: string; className?: string }) {
  const [text, setText] = useState(value), field = useRef<HTMLInputElement>(null), id = useId()
  useEffect(() => { if (document.activeElement !== field.current) setText(value) }, [value])
  useEffect(() => { if (text === value) return; const t = setTimeout(() => onFind(text), 250); return () => clearTimeout(t) }, [text, value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={`lk-pick ${className}`} data-set={!!value || undefined}><label htmlFor={id}>{label}</label><input id={id} ref={field} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={none} spellCheck={false} autoComplete="off" /></div>
}
export function Select({ label, value, onPick, none = "", children, className = "" }: { label: string; value: string; onPick: (v: string) => void; /** the value that narrows nothing */ none?: string; children: ReactNode; className?: string }) {
  const id = useId()
  return <div className={`lk-pick ${className}`} data-set={value !== none || undefined}><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={(e) => onPick(e.target.value)}>{children}</select></div>
}
/** A phone has no heads to press. `always` is for a list that can be sorted by more than its heads. */
export const SortBy = <R,>({ order, always }: { order: Order<R>; always?: boolean }) => <>
  <Select className={always ? "" : "md:hidden!"} label="Sort" value={order.k} none={order.k} onPick={(k) => order.put(k)}>{order.cols.filter((c) => c.by).map((c) => <option key={c.k} value={c.k}>{c.head}</option>)}</Select>
  <Button className="md:hidden!" onClick={order.turn}>Reverse</Button>
</>

/** Rows sorted from their heads, the first `top` of them until the rest is asked for. `open` unfolds more under a row that has more. Without `order` the rows stay as given. */
export function Listed<R>({ cols, rows, order, rowKey, label, top, open, note }: { cols: Col<R>[]; rows: readonly R[]; order?: Order<R>; rowKey: (row: R) => string; label: string; top?: number; open?: (row: R) => ReactNode; /** a line under the table */ note?: ReactNode }) {
  const [all, setAll] = useOpened(label), [at, setAt] = useState<string | null>(null), sorted = order ? order.sort(rows) : rows, shown = top && !all ? sorted.slice(0, top) : sorted, opens = !!open && shown.some(open), long = !!top && rows.length > top
  return <>
    <Paper flush className="lk-scroll">
      <table className="lk-table" aria-label={label}>
        <thead><tr>{cols.map((c) => { const on = order?.k === c.k; return <th key={c.k} scope="col" data-tip={order && c.by ? undefined : c.tip} tabIndex={c.tip && !(order && c.by) ? 0 : undefined} data-num={c.num || undefined} className={c.className} style={{ width: c.width }} aria-sort={order && c.by && (on ? (order.dir === "asc" ? "ascending" : "descending") : "none")}>
          {order && c.by ? <button type="button" data-tip={c.tip} onClick={() => (on ? order.turn() : order.put(c.k))}>{c.head}{on && <CaretDown size={12} weight="bold" aria-hidden style={{ rotate: order.dir === "asc" ? "180deg" : undefined }} />}</button> : c.head}</th> })}</tr></thead>
        <tbody>{shown.map((r) => { const k = rowKey(r), more = open?.(r), on = at === k; return <Fragment key={k}>
          <tr data-more={!!more || undefined} onClick={more ? (e) => { if (forRow(e)) setAt(on ? null : k) } : undefined}>{cols.map((c, i) => <td key={c.k} data-num={c.num || undefined} className={c.className} data-wide={c.wide || undefined} data-l={i ? c.head : undefined}>
            {opens && !i ? <span className="lk-more"><button type="button" data-idle={!more || undefined} aria-expanded={on} aria-label={on ? "Hide details" : "Show details"} data-tip={more ? on ? "Hide details" : "Show details" : undefined} onClick={() => setAt(on ? null : k)}><CaretRight size={13} weight="bold" aria-hidden /></button><div>{c.cell(r)}</div></span> : c.cell(r)}</td>)}</tr>
          {on && more && <tr className="lk-under"><td colSpan={cols.length}>{more}</td></tr>}
        </Fragment> })}</tbody>
      </table>
    </Paper>
    {(long || !!note) && <p className="lk-all">{long && <Button kind="quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show only ${top}` : `Show all ${n(rows.length)}`}</Button>}{note}</p>}
  </>
}
