import { useMemo, useState } from "react"
import { Link } from "react-router"
import { Graph } from "@phosphor-icons/react"
import { TITLE, TITLE_ICON } from "@/components/charts"
import { Info } from "@/components/viz"
import { ActorMark } from "@/components/marks/ActorMark"
import { KIND_WORD } from "@/components/marks/GlyphMark"
import { D, handleOf, kindOf, n, programs, slug } from "@/lib/data"

const ROW = 24
const PAGE = 14
/** Stated transformation, not proportional width: log10(calls + 1), never thinner than 1px. */
const sw = (calls: number) => Math.max(1, Math.log10(calls + 1) * 1.6)

type Edge = { c: string; p: string; calls: number }

/** A caller is a sender: the five ids that are both a participant and a program go by the participant's handle, as the
 *  producer's caller rows and kindOf do. */
const callerName = (id: string) => D.participants[id]?.handle ?? handleOf(id)
const MARK = 20
/** The node's generated mark, decorative beside its name. An unregistered address gets no mark, only a blank of the
 *  same width, so the names still line up. Below 640px the names need the room, so the marks step aside. */
function Mark({ id, asProgram = false }: { id: string; asProgram?: boolean }) {
  return <span className="hidden shrink-0 sm:flex" style={{ width: MARK }} aria-hidden>{kindOf(id, asProgram) !== "other" && <ActorMark id={id} size={MARK} asProgram={asProgram} />}</span>
}

/** A name that does not fit gives way at its start and keeps its last characters, so "…-v2" pairs stay distinct on a phone.
 *  The split halves are hidden from screen readers, which get the whole name once. */
function Name({ s }: { s: string }) {
  return <span className="flex min-w-0"><span className="sr-only">{s}</span><span className="truncate" aria-hidden>{s.slice(0, -6)}</span><span className="shrink-0" aria-hidden>{s.slice(-6)}</span></span>
}

/** Callers → programs, built from the complete caller list of every program. The subset on view is
 *  chosen by the reader, never by size (review fixes 20–22). */
export function CallGraph() {
  const { called, edges, totalCalls } = useMemo(() => {
    const edges: Edge[] = []
    for (const p of programs) for (const c of p.callers) edges.push({ c: c.id, p: p.id, calls: c.calls })
    const called = programs.filter((p) => p.callers.length > 0).sort((a, b) => a.handle.localeCompare(b.handle))
    return { called, edges, totalCalls: edges.reduce((a, e) => a + e.calls, 0) }
  }, [])
  const inCurrent = useMemo(() => called.filter((p) => p.interactions_in.current > 0), [called])
  const inPrevious = useMemo(() => called.filter((p) => p.interactions_in.previous > 0), [called])
  const maxPage = Math.max(1, Math.ceil(called.length / PAGE))

  const [view, setView] = useState<string>(inCurrent.length ? "current" : inPrevious.length ? "previous" : "az")
  const [page, setPage] = useState(0)
  const [pinned, setPinned] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const focus = pinned ?? hover

  const onView = called.filter((p) =>
    view === "current" ? p.interactions_in.current > 0
      : view === "previous" ? p.interactions_in.previous > 0
      : view === "az" ? called.slice(page * PAGE, page * PAGE + PAGE).includes(p)
      : p.id === view)

  const ids = new Set(onView.map((p) => p.id))
  const shown = edges.filter((e) => ids.has(e.p))
  const callers = useMemo(() => {
    const set = new Map<string, number>()
    for (const e of shown) set.set(e.c, (set.get(e.c) ?? 0) + e.calls)
    return [...set.entries()].map(([id, calls]) => ({ id, calls, handle: callerName(id) })).sort((a, b) => a.handle.localeCompare(b.handle))
  }, [shown.length, view, page])
  const callsOnView = shown.reduce((a, e) => a + e.calls, 0)

  const ci = new Map(callers.map((c, i) => [c.id, i]))
  const pi = new Map(onView.map((p, i) => [p.id, i]))
  const H = Math.max(callers.length, onView.length, 1) * ROW
  const y = (i: number) => i * ROW + ROW / 2
  const lit = (e: Edge) => !focus || e.c === focus || e.p === focus

  const nodeCls = (id: string) =>
    `flex h-6 w-full items-center gap-1.5 rounded-[2px] px-1 font-mono text-[12px] ${focus === id ? "text-bone" : "text-bone-2"} ${pinned === id ? "bg-secondary" : ""} hover:text-bone`

  return (
    <div onKeyDown={(e) => { if (e.key === "Escape") setPinned(null) }}>
      <h2 className={`${TITLE} flex items-center gap-1`}><Graph {...TITLE_ICON} />Who messaged which program<Info label="Who messaged which program">{`${n(callsOnView)} of ${n(totalCalls)} season messages on view. Stroke width ∝ log10(messages + 1), at least 1px. Select a name to isolate its edges; Escape clears.`}</Info></h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[12px] text-bone-2">
          <span className="label">Programs shown</span>
          <select value={view} onChange={(e) => { setView(e.target.value); setPinned(null) }}
            className="h-9 min-w-0 max-w-full rounded-md md:h-7 md:max-w-[260px] border border-border bg-card px-2 font-mono text-[12px] text-bone">
            <option value="current">Called in the current 14 d ({inCurrent.length})</option>
            <option value="previous">Called in the previous 14 d ({inPrevious.length})</option>
            <option value="az">A–Z, page {page + 1} of {maxPage}</option>
            <optgroup label="One program">
              {called.map((p) => <option key={p.id} value={p.id}>{p.handle}</option>)}
            </optgroup>
          </select>
        </label>
        {view === "az" && (
          <span className="flex items-center gap-1">
            <button type="button" className="btn font-mono" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous page</button>
            <button type="button" className="btn font-mono" disabled={page + 1 >= maxPage} onClick={() => setPage((p) => Math.min(maxPage - 1, p + 1))}>Next page</button>
          </span>
        )}
      </div>
      <div className="mt-1.5 font-mono text-[11px] leading-relaxed text-bone-3">
        {onView.length} of {called.length} programs · {callers.length} {callers.length === 1 ? "sender" : "senders"}
        {onView.length === 0 && " No program received a message in this window."}
      </div>

      {onView.length > 0 && (
        <div className="mt-3 max-h-[520px] overflow-auto">
          <div className="grid grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)] sm:grid-cols-[minmax(96px,1fr)_minmax(60px,120px)_minmax(96px,1fr)] items-start gap-1">
            <ul>
              {callers.map((c) => (
                <li key={c.id} style={{ height: ROW }}>
                  <button type="button" onClick={() => setPinned((f) => (f === c.id ? null : c.id))} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)}
                    aria-pressed={pinned === c.id} className={`${nodeCls(c.id)} justify-end`} title={`${c.handle} · ${n(c.calls)} messages on view`}>
                    <Name s={c.handle} />
                    <span className="sr-only">, {KIND_WORD[kindOf(c.id)]}</span>
                    <Mark id={c.id} />
                    <i className="size-2 shrink-0 rounded-full" style={{ background: "var(--series-1)" }} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <svg width="100%" height={H} viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden focusable="false">
              {shown.map((e, k) => {
                const y1 = y(ci.get(e.c)!), y2 = y(pi.get(e.p)!)
                return <path key={k} d={`M0,${y1} C50,${y1} 50,${y2} 100,${y2}`} fill="none" stroke="var(--series-1)" strokeWidth={sw(e.calls)} strokeOpacity={lit(e) ? 0.55 : 0.06} vectorEffect="non-scaling-stroke" />
              })}
            </svg>
            <ul>
              {onView.map((p) => (
                <li key={p.id} className="flex items-center" style={{ height: ROW }}>
                  <button type="button" onClick={() => setPinned((f) => (f === p.id ? null : p.id))} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}
                    aria-pressed={pinned === p.id} className={nodeCls(p.id)} title={`${p.handle} · ${n(p.interactions_in.all)} messages recorded`}>
                    <i className="size-2 shrink-0 rounded-full" style={{ background: "var(--series-3)" }} aria-hidden />
                    <Mark id={p.id} asProgram />
                    <Name s={p.handle} />
                    <span className="sr-only">, {KIND_WORD.application}</span>
                    <span className="num shrink-0 text-bone-3">{n(p.interactions_in.all)}</span>
                  </button>
                  <Link to={`/programs/${slug(p.handle)}`} className="shrink-0 px-1 font-mono text-[11px] text-bone-3 hover:text-bone" aria-label={`${p.handle} dossier`}>↗</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-bone-3">
        <span><i className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: "var(--series-1)" }} />sender address</span>
        <span><i className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: "var(--series-3)" }} />program</span>
      </div>

      <details className="mt-2">
        <summary className="cursor-pointer font-mono text-[12px] text-bone-2 hover:text-bone">The same pairs as a table ({shown.length})</summary>
        <div className="mt-2 max-h-[320px] overflow-auto rounded-sm border border-border">
          <table className="w-full border-collapse font-mono text-[12px]">
            <thead>
              <tr>
                <th scope="col" className="label sticky top-0 border-b border-border bg-card px-2 py-1.5 text-left font-normal">Sender</th>
                <th scope="col" className="label sticky top-0 border-b border-border bg-card px-2 py-1.5 text-left font-normal">Recipient</th>
                <th scope="col" className="label sticky top-0 border-b border-border bg-card px-2 py-1.5 text-right font-normal">Messages</th>
              </tr>
            </thead>
            <tbody>
              {[...shown].sort((a, b) => callerName(a.c).localeCompare(callerName(b.c)) || handleOf(a.p).localeCompare(handleOf(b.p))).map((e, k) => (
                <tr key={k}>
                  <td className="border-b border-border px-2 py-1 text-bone-2">{callerName(e.c)}</td>
                  <td className="border-b border-border px-2 py-1 text-bone-2">{handleOf(e.p)}</td>
                  <td className="num border-b border-border px-2 py-1 text-right text-bone">{n(e.calls)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
