import { n } from "@/lib/data"
import { Children, Fragment, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { Link, useLocation, useNavigationType } from "react-router"
import { amount, headline } from "@/components/vara"
import { Logo } from "@/components/Logo"
import { ArrowRight, CaretDown, CaretRight, GithubLogo, XLogo } from "@phosphor-icons/react"
import { Pop, Term } from "@/components/Term"
import { Num } from "@/components/live"
import { STATES, type Word as Hard } from "@/lib/plain"

const off = (to: string) => /^(https?:|mailto:)/.test(to)

/** The page's own heading. `aside` sits at its right on wide screens (a switch, a key). */
export function PageHead({ title, sub, aside }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return <header className="lk-head"><div><h1>{headline(typeof title === "string" ? title.replace(/…(?=[0-9a-zA-Z])/g, "…\u2060").replace(/(\d) (?=\p{L})/gu, "$1\u00a0") : title)}</h1>{sub && <p>{sub}</p>}</div>{aside}</header>
}

/** The small "?" beside a name: what it means or how it is counted, for the reader who asks. */
const Ask = ({ about }: { about: ReactNode }) => <Pop className="lk-ask" about={about}><span aria-hidden>?</span><span className="sr-only">What this is</span></Pop>

/** A part of a page under its own heading. No rule, no box: space sets it apart. `about` goes behind a "?" beside the name. */
export function Section({ title, about, aside, id, children }: { title: ReactNode; about?: ReactNode; aside?: ReactNode; id?: string; children: ReactNode }) {
  return <section id={id} className="lk-section"><header><h2>{headline(title)}{about && <Ask about={about} />}</h2>{aside}</header>{children}</section>
}

/** A headline number under its name, in a <div className="lk-figures">. Its digits roll. `to` makes it the way to what it counts ("#part" on the same page); `about` opens a plain sentence, which then needs no place on the page. */
export function Figure({ name, note, to, about, children }: { name: ReactNode; note?: ReactNode; to?: string; about?: ReactNode; children: ReactNode }) {
  const value = Array.isArray(children) && children.every((c) => typeof c === "string" || typeof c === "number") ? children.join("") : children
  const all = <><span className="lk-figure-name">{name}{to && <>{"\u2060"}<ArrowRight size={12} weight="bold" aria-hidden /></>}</span><b>{Children.map(value, (c) => (typeof c === "string" || typeof c === "number" ? <Num>{c}</Num> : c))}</b>{note && <small>{amount(note)}</small>}</>
  return to?.startsWith("#") ? <Jump className="lk-figure" to={to.slice(1)}>{all}</Jump> : to ? <Link className="lk-figure" to={to}>{all}</Link> : about ? <div className="lk-figure"><Pop className="lk-figure-press" about={about}>{all}</Pop></div> : <div className="lk-figure">{all}</div>
}

/** One subject of a dashboard on its own white sheet. `aside` sits at the right of its name: a control, or the way to the whole page. `span` is its width in a <div className="lk-grid"> of twelve. `about` goes behind a "?" beside the name. */
export function Panel({ title, about, aside, id, span, children }: { title: ReactNode; about?: ReactNode; aside?: ReactNode; id?: string; span?: 4 | 5 | 6 | 7 | 8; children: ReactNode }) {
  return <section id={id} className="lk-panel" data-span={span}><header><h2>{headline(title)}{about && <Ask about={about} />}</h2>{aside}</header>{children}</section>
}

/** Ticket paper for anything that is read closely: tables, facts, long text. `flush` drops the padding for a table. */
export function Paper({ flush, className = "", ...rest }: ComponentProps<"div"> & { flush?: boolean }) {
  return <div className={`lk-paper ${className}`} data-flush={flush || undefined} {...rest} />
}

/** One thing in a list, on its own slip of paper. With `to` it lifts under the pointer and goes down when pressed.
 *  `cols` is its grid on wide screens ("176px 1fr 110px"); put a list of them in <ol className="lk-tickets">. */
export function Ticket({ to, cols, className = "", children }: { to?: string; cols?: string; className?: string; children: ReactNode }) {
  const p = { className: `lk-ticket ${className}`, style: cols ? { "--cols": cols } as React.CSSProperties : undefined, children }
  return to ? off(to) ? <a href={to} {...p} /> : <Link to={to} {...p} /> : <div {...p} />
}

/** A state as a word: answered, failed, waiting. Only what went wrong is in colour. Never a chip or a dot. */
export function Word({ tone, tip, children }: { tone?: "failed"; tip?: string; children: ReactNode }) {
  const key = typeof children === "string" ? children.charAt(0).toUpperCase() + children.slice(1) : ""
  return <b className="lk-word" data-tone={tone} data-tip={tip ?? STATES[key]}>{children}</b>
}

/** A paper tag with its punched hole, for what hangs and waits: say what it waits for and the block. Not for states. */
export function Tag({ tone, children }: { tone?: "failed"; children: ReactNode }) {
  return <span className="lk-tag" data-tone={tone}>{children}</span>
}

/** Whether a press on a row is meant for the row: not for a link in it, and not the end of marking text to copy. */
export const forRow = (e: React.MouseEvent) => !(e.target as Element).closest("a, button, [popover]") && !getSelection()?.toString()

export interface Col<R> { head: string; tip?: string; /** makes the head explain itself; not for one that sorts */ term?: Hard; cell: (row: R) => ReactNode; num?: boolean; wide?: boolean; /** makes the head a button that sorts by this */ by?: (row: R) => number | string; width?: string }
/** A table. The first column names the row. `sort` is the head it starts sorted by, largest first; `top` shows that many
 *  rows and a button for the rest; `open` gives every row a part that unfolds under it. On a phone each row becomes a
 *  short list with the column names beside the values; `wide` gives a column the full width there. */
export function Table<R>({ cols, rows, rowKey, label, sort, top, open, every, note }: { cols: Col<R>[]; rows: readonly R[]; rowKey: (row: R) => string; label?: string; sort?: string; top?: number; every?: string; /** a line under the table */ note?: ReactNode; open?: (row: R) => ReactNode }) {
  const [by, setBy] = useKept(`${label} sort`, { head: sort, up: false }), [all, setAll] = useOpened(label), [at, setAt] = useState<string | null>(null)
  const get = cols.find((c) => c.head === by.head)?.by, up = by.up ? 1 : -1
  const sorted = get ? [...rows].sort((a, b) => { const x = get(a), y = get(b); return (x < y ? -1 : x > y ? 1 : 0) * up }) : rows, shown = top && !all ? sorted.slice(0, top) : sorted, long = !!top && rows.length > top
  const name = (head: string) => /\bon Ethereum$/i.test(head) ? <><Logo of="Ethereum" size={16} /> {head}</> : head
  return <>
    <Paper flush className="lk-scroll">
      <table className="lk-table" aria-label={label}>
        <thead><tr>{cols.map((c) => <th key={c.head} scope="col" data-tip={c.by ? undefined : c.tip} tabIndex={c.tip && !c.by && !c.term ? 0 : undefined} data-num={c.num || undefined} style={{ width: c.width }} aria-sort={c.by && (c.head === by.head ? (by.up ? "ascending" : "descending") : "none")}>
          {c.by ? <button type="button" data-tip={c.tip} onClick={() => setBy({ head: c.head, up: c.head === by.head && !by.up })}>{name(c.head)}{c.head === by.head && <CaretDown size={12} weight="bold" aria-hidden style={{ rotate: by.up ? "180deg" : undefined }} />}</button> : c.term ? <Term word={c.term}>{c.head}</Term> : name(c.head)}</th>)}</tr></thead>
        <tbody>{shown.map((r) => { const k = rowKey(r), on = at === k, turn = () => setAt(on ? null : k); return <Fragment key={k}>
          <tr data-more={!!open || undefined} onClick={open && ((e) => { if (forRow(e)) turn() })}>{cols.map((c, i) => <td key={c.head} data-num={c.num || undefined} data-wide={c.wide || undefined} data-l={i ? c.head : undefined}>
            {open && !i ? <span className="lk-more"><button type="button" aria-expanded={on} aria-label={on ? "Hide details" : "Show details"} data-tip={on ? "Hide details" : "Show details"} onClick={turn}><CaretRight size={13} weight="bold" aria-hidden /></button><div>{amount(c.cell(r))}</div></span> : amount(c.cell(r))}</td>)}</tr>
          {on && <tr className="lk-under"><td colSpan={cols.length}>{open!(r)}</td></tr>}
        </Fragment> })}</tbody>
      </table>
    </Paper>
    {(long || !!note) && <p className="lk-all">{long && <Button kind="quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show only ${top}` : `Show all ${every ?? n(rows.length)}`}</Button>}{note && <span>{note}</span>}</p>}
  </>
}

/** Nothing to give in a table's cell: a word on a wide screen, and no line at all on a phone. */
export const None = ({ children = "None" }: { children?: ReactNode }) => <span data-none className="text-soft">{children}</span>

/** A list as tall as its neighbour, with only the rows that fit whole. */
export function Fill({ children }: { children: ReactNode }) {
  const at = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const list = at.current!, look = () => { const end = list.getBoundingClientRect().right - 1; for (const row of list.children as HTMLCollectionOf<HTMLElement>) row.inert = row.getBoundingClientRect().left > end }
    const seen = new ResizeObserver(look)
    seen.observe(list)
    return () => seen.disconnect()
  }, [children])
  return <ul ref={at} className="lk-rows lk-fill" data-whole>{children}</ul>
}

/** Names and their values, one pair a line. */
export function Facts({ rows }: { rows: ([string, ReactNode] | false | null | undefined)[] }) {
  return <dl className="lk-facts">{rows.map((r) => r && <div key={r[0]}><dt>{r[0]}</dt><dd>{amount(r[1])}</dd></div>)}</dl>
}

type KeyProps = { kind?: "paper" | "lead" | "quiet"; size?: "small"; to?: string; children: ReactNode } & Omit<ComponentProps<"button">, "children">
/** A key. `lead` is filled: one a view, for the main thing to do. `quiet` is a line of text. With `to` it is a link. */
export function Button({ kind = "paper", size, to, className = "", children, ...rest }: KeyProps) {
  const p = { className: `lk-key ${className}`, "data-kind": kind, "data-size": size }
  if (to) return off(to) ? <a href={to} {...p}>{children}</a> : <Link to={to} {...p}>{children}</Link>
  return <button type="button" {...p} {...rest}>{children}</button>
}

/** A link in running text. One that leaves the site says so to screen readers and shows a small arrow. */
export function A({ to, className = "", children, title, ...rest }: { to: string; children: ReactNode } & Omit<ComponentProps<"a">, "href">) {
  const Social = /^https?:\/\/(www\.)?github\.com(\/|$)/i.test(to) ? GithubLogo : /^https?:\/\/(www\.)?x\.com(\/|$)/i.test(to) ? XLogo : null
  const name = Social === GithubLogo ? "GitHub" : "X"
  if (!off(to)) return <Link to={to} data-tip={title} className={`lk-link ${className}`} {...rest}>{children}</Link>
  return <a href={to} className={`lk-link ${className}`} target="_blank" rel="noopener" data-tip={title} {...rest}>{Social && <><Social size={17} className="lk-social" data-tip={typeof children === "string" && children.includes(name) ? undefined : name} aria-hidden /> </>}{children}<svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M3 1.5h6.5V8M9 2 1.5 9.5" /></svg><span className="sr-only"> (opens in a new tab)</span></a>
}

/** A link to a part of this page, with what the page is narrowed to kept in the address. */
export function Jump({ to, ...rest }: { to: string } & Omit<ComponentProps<typeof Link>, "to">) { return <Link to={{ search: useLocation().search, hash: to }} {...rest} /> }

type FieldProps = { label: string; hint?: ReactNode; error?: ReactNode; multiline?: boolean } & ComponentProps<"input"> & Pick<ComponentProps<"textarea">, "rows">
/** A labelled well to type in. The error stays under it with what was typed. For a select, use className="lk-well". */
export function Field({ label, hint, error, multiline, className = "", ...rest }: FieldProps) {
  const p = { className: `lk-well ${className}`, "aria-invalid": error ? true : undefined }
  return <label className="lk-field"><span>{label}</span>{multiline ? <textarea {...p} {...rest as ComponentProps<"textarea">} /> : <input {...p} {...rest} />}{error ? <small role="alert">{error}</small> : hint && <small>{hint}</small>}</label>
}

/** One of a few: a row of keys in a well, the chosen one standing up. Arrow keys move the choice. */
export function Choice<V extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [V, ReactNode])[]; value: V; onChange: (v: V) => void }) {
  const move = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0
    if (!d) return
    e.preventDefault()
    const i = (options.findIndex(([v]) => v === value) + d + options.length) % options.length
    onChange(options[i][0]); (e.currentTarget.children[i] as HTMLElement).focus()
  }
  return <div role="radiogroup" aria-label={label} className="lk-tabs" onKeyDown={move}>{options.map(([v, text], i) => <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value || (!i && !options.some(([x]) => x === value)) ? 0 : -1} onClick={() => onChange(v)}>{text}</button>)}</div>
}

/** More, folded away until asked for. */
export function Fold({ summary, open, children }: { summary: ReactNode; open?: boolean; children: ReactNode }) {
  return <details className="lk-fold" open={open}><summary>{summary}</summary><div>{children}</div></details>
}

/** A small key that copies `text` and says whether it did. */
export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [said, setSaid] = useState(""), t = useRef(0)
  useEffect(() => () => clearTimeout(t.current), [])
  const say = (word: string) => { setSaid(word); clearTimeout(t.current); t.current = window.setTimeout(() => setSaid(""), 1600) }
  return <button type="button" className="lk-key" data-size="small" aria-pressed={said === "Copied"} onClick={() => navigator.clipboard.writeText(text).then(() => say("Copied"), () => say("Could not copy"))}><span aria-live="polite">{said || label}</span></button>
}

/** A reading of none: the figure and what there was none of ("messages in 30 days"). */
export function Zero({ children }: { children: ReactNode }) {
  return <p className="lk-zero"><b>0</b><span>{children}</span></p>
}
/** Nobody has looked yet: an empty place where the paper would lie. Say what and, if known, why or when. */
export function NotRead({ what, why }: { what?: ReactNode; why?: ReactNode }) {
  return <div className="lk-notread"><b>Not read</b>{what && <div>{what}</div>}{why && <span>{why}</span>}</div>
}
const kept = new Map<string, unknown>()
/** A choice made on a page, such as how a table is sorted. Going Back finds it as it was left; a new visit starts afresh. */
function useKept<T>(name: string, start: T) {
  const at = `${useLocation().pathname} ${name}`, back = useNavigationType() === "POP"
  const [now, set] = useState<T>(() => { if (!back) kept.delete(at); return kept.has(at) ? kept.get(at) as T : start })
  return [now, (x: T) => { kept.set(at, x); set(x) }] as const
}
/** Whether a long list shows all its rows. */
export const useOpened = (label = "") => useKept(label, false)

/** We tried and could not read it: a voided slip. Never a zero, never a dash. A server that was away is asked again by itself, and at once when the reader says so. */
export function Unavailable({ what, why }: { what?: ReactNode; why?: ReactNode }) {
  const [busy, setBusy] = useState(false)
  return <div className="lk-unavailable"><b>Unavailable</b>{what && <div>{what}</div>}{why && <span>{why}</span>}
    {typeof why === "string" && /^The server /.test(why) && <Button size="small" className="mt-2" aria-disabled={busy} onClick={() => { if (busy) return; setBusy(true); setTimeout(() => setBusy(false), 2000); dispatchEvent(new Event("aan:again")) }}>{busy ? "Trying again" : "Try again"}</Button>}</div>
}

/** The place where something is about to lie. */
export function Skeleton({ w = "100%", h = 20, className = "" }: { w?: number | string; h?: number | string; className?: string }) {
  return <span aria-hidden className={`lk-skel ${className}`} style={{ width: w, height: h }} />
}
