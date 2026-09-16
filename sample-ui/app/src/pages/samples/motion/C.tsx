import { useCallback, useEffect, useRef, useState } from "react"
import { Bar, BarChart, Cell, YAxis, usePlotArea, type PlotArea } from "recharts"
import { AnimatePresence, LayoutGroup, motion, useInView, useReducedMotion } from "motion/react"
import { ArrowsDownUp, CaretDown, X } from "@phosphor-icons/react"
import { ChartContainer } from "@/components/ui/chart"
import { TICK, dot } from "@/components/viz"
import { ActorMark } from "@/components/marks/ActorMark"
import { fmtDate, fmtDay, n, plural } from "@/lib/data"
import { BIN_LABELS, DUR, EASE, LABELS, SHOW_FIRST, SORTS, binFill, byDate, dossierOf, filterRows, marks, months, orderRows, rows, season, senders, strip, type Row, type SortKey } from "./data"
import { Block } from "./frame"

/* Variant C: the five moves written straight onto the Motion engine — one shared-layout id per move, `layout` on
   the rows that have to get out of the way, `AnimatePresence` where something leaves, and one `useInView`. Nothing
   here is generic: each block carries only the state and the styles its own move needs. */

/** One spring for every shared-layout move: stiffness 400 damping 36 settles in about 250 ms and never overshoots. */
const SPRING = { type: "spring" as const, stiffness: 400, damping: 36 }
const MOVE = { duration: 0.28, ease: EASE }
const FADE = { duration: 0.18, ease: EASE }

export function VariantC() {
  return (
    <>
      <Block n={1} powered="Motion engine: one layoutId ring inside a LayoutGroup around the three views.">
        <LinkedHover />
      </Block>
      <Block n={2} powered="Motion engine: layoutId on the row box, its mark and its handle; layout on the rows below.">
        <RowToDossier />
      </Block>
      <Block n={3} powered="Motion engine: a layoutId pill behind the selection, layout rows in AnimatePresence popLayout.">
        <ChipsAndSort />
      </Block>
      <Block n={4} powered="Motion engine: AnimatePresence animating the extra rows from height 0 to auto.">
        <ShowAll />
      </Block>
      <Block n={5} powered="Motion engine: useInView once, staggerChildren variants, dark to bone.">
        <MarksIgnite />
      </Block>
    </>
  )
}

/* 1 ────────────────────────────────────────────────────────────── linked hover */

type View = "chart" | "heat" | "strip"
type Lit = { date: string; view: View } | null

/** One day, in whichever of the three views: a real button, so hover and focus light the same date. The ring is a
 *  single element with one layoutId, rendered inside the view the pointer or the focus is in, so it travels from the
 *  calendar cell to the bar it belongs to instead of appearing there. */
function DayHit({ date, value, view, lit, onLit, mix = 18, fill = "transparent", className, children }: {
  date: string
  value: number
  view: View
  lit: Lit
  onLit: (l: Lit) => void
  /** how much bone the linked fill takes */
  mix?: number
  fill?: string
  className?: string
  children?: React.ReactNode
}) {
  const on = lit?.date === date
  return (
    <button
      type="button"
      aria-label={`${fmtDay(date, true)}: ${n(value)} queued messages`}
      onMouseEnter={() => onLit({ date, view })}
      onFocus={() => onLit({ date, view })}
      style={{ background: on ? `color-mix(in oklab, var(--aan-bone) ${mix}%, ${fill})` : fill }}
      className={`relative rounded-[1px] transition-colors duration-150 motion-reduce:transition-none ${className ?? ""}`}
    >
      {children}
      {on && lit?.view === view && (
        <motion.span layoutId="c-day-ring" transition={SPRING} className="pointer-events-none absolute -inset-px rounded-[2px] border border-bone" />
      )}
    </button>
  )
}

/** The plot rectangle of the bar chart, so the day buttons can sit exactly over the bars. */
function PlotProbe({ onPlot }: { onPlot: (p: PlotArea) => void }) {
  const plot = usePlotArea()
  useEffect(() => { if (plot) onPlot(plot) }, [plot, onPlot])
  return null
}

function LinkedHover() {
  const [lit, setLit] = useState<Lit>(null)
  const [plot, setPlot] = useState<PlotArea | null>(null)
  const onPlot = useCallback((p: PlotArea) => setPlot((old) => (old && old.x === p.x && old.y === p.y && old.width === p.width && old.height === p.height ? old : p)), [])
  const day = lit ? byDate.get(lit.date) : undefined
  const clear = () => setLit(null)
  return (
    <LayoutGroup id="c1">
      {/* one clear for all three views: moving between cells never unmounts the ring, so it keeps travelling */}
      <div
        className="grid max-w-[900px] gap-4"
        onMouseLeave={clear}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) clear() }}
      >
        <div>
          <div className="label">queued messages per day · {n(season.length)} UTC days</div>
          <div className="relative mt-1">
            <ChartContainer
              config={{ interactions: { label: "Queued messages", color: "var(--series-1)" } }}
              initialDimension={{ width: 760, height: 132 }}
              className="aspect-auto h-[132px] w-full [&_.recharts-rectangle]:transition-[fill-opacity] [&_.recharts-rectangle]:duration-150 motion-reduce:[&_.recharts-rectangle]:transition-none"
            >
              <BarChart data={season} margin={{ left: 0, right: 2, top: 6, bottom: 0 }} accessibilityLayer={false}>
                <YAxis width={56} tickLine={false} axisLine={false} tick={TICK} tickFormatter={(v) => n(Number(v))} allowDecimals={false} />
                <Bar dataKey="interactions" isAnimationActive={false}>
                  {season.map((r) => <Cell key={r.date} fill="var(--series-1)" fillOpacity={lit?.date === r.date ? 1 : r.partial ? 0.35 : 0.7} />)}
                </Bar>
                <PlotProbe onPlot={onPlot} />
              </BarChart>
            </ChartContainer>
            {plot && (
              <div className="absolute grid" style={{ left: plot.x, top: plot.y, width: plot.width, height: plot.height, gridTemplateColumns: `repeat(${season.length}, 1fr)` }}>
                {season.map((r) => <DayHit key={r.date} date={r.date} value={r.interactions} view="chart" lit={lit} onLit={setLit} mix={10} className="h-full" />)}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="label">the same days as a heatmap, one row per month</div>
          <div className="mt-1 grid gap-1">
            {months.map((m) => (
              <div key={m.key} className="grid grid-cols-[26px_repeat(31,minmax(0,1fr))] items-center gap-[2px]">
                <span className="font-mono text-[11px] text-bone-3">{m.label}</span>
                {m.cells.map((c, i) => c
                  ? <DayHit key={i} date={c.date} value={c.interactions} view="heat" lit={lit} onLit={setLit} fill={binFill(c.interactions)} className="aspect-square" />
                  : <i key={i} className="block aspect-square" />)}
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-bone-2">
            {BIN_LABELS.map((l, i) => (
              <span key={l} className="flex items-center gap-1.5"><i aria-hidden className="size-2.5 rounded-[1px]" style={{ background: binFill([0, 1, 10, 100, 1000][i]) }} />{l}</span>
            ))}
            <span className="text-bone-3">queued messages, log bins</span>
          </div>
        </div>

        <div>
          <div className="label">the newest {n(strip.length)} days</div>
          <div className="mt-1 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-[3px] sm:grid-cols-[repeat(28,minmax(0,1fr))]">
            {strip.map((r) => (
              <DayHit key={r.date} date={r.date} value={r.interactions} view="strip" lit={lit} onLit={setLit} fill={binFill(r.interactions)} className="grid aspect-square place-items-center">
                <span aria-hidden className="font-mono text-[10px] leading-none text-bone">{Number(r.date.slice(8))}</span>
              </DayHit>
            ))}
          </div>
        </div>

        <p className="min-h-[18px] font-mono text-[12px] leading-none text-bone-2">
          {day
            ? <>{fmtDay(day.date, true)} · <b className="num font-medium text-bone">{n(day.interactions)}</b> queued messages{day.partial ? " · partial day, up to capture" : ""}</>
            : "Hover or focus a day in any view; the same date lights in the other two."}
        </p>
      </div>
    </LayoutGroup>
  )
}

/* 2 ────────────────────────────────────────────────────────── row to dossier */

/** Both header and rows take this template, so the columns line up without a table element: the row has to be one
 *  button, and a button cannot wrap table cells. */
const COLS = "grid-cols-[20px_minmax(0,1fr)_88px_56px] md:grid-cols-[20px_minmax(0,1.1fr)_minmax(0,0.9fr)_112px_108px_80px_64px_88px]"
const SHELL = `grid ${COLS} items-center gap-x-2 md:gap-x-3`

function RowToDossier() {
  const [open, setOpen] = useState<string | null>(null)
  const [back, setBack] = useState<string | null>(null)
  const head = useRef<HTMLDivElement>(null)
  const hits = useRef(new Map<string, HTMLButtonElement | null>())
  const close = useCallback(() => { if (open) setBack(open); setOpen(null) }, [open])
  // focus returns to the row the head grew out of, once that row is back in the DOM
  useEffect(() => { if (back) { hits.current.get(back)?.focus(); setBack(null) } }, [back])
  useEffect(() => {
    if (!open) return
    head.current?.focus()
    const down = (e: Event) => { if (head.current && !head.current.contains(e.target as Node)) close() }
    document.addEventListener("pointerdown", down)
    return () => document.removeEventListener("pointerdown", down)
  }, [open, close])
  return (
    <div className="min-w-0">
      <div className={`${SHELL} border-b border-border pb-1.5 font-mono text-[11px] text-bone-3`}>
        <span />
        <span>handle</span>
        <span className="hidden md:block">owner</span>
        <span className="hidden md:block">label</span>
        <span>storage</span>
        <span className="text-right">season</span>
        <span className="hidden text-right md:block">14 d</span>
        <span className="hidden md:block">registered</span>
      </div>
      <div className="grid">
        {rows.map((r) => open === r.id ? (
          <Dossier key={r.id} ref={head} row={r} onClose={close} />
        ) : (
          <motion.button
            key={r.id}
            ref={(el) => { hits.current.set(r.id, el) }}
            type="button"
            layoutId={`c2-box-${r.id}`}
            transition={SPRING}
            aria-expanded={false}
            onClick={() => setOpen(r.id)}
            className={`${SHELL} border-b border-border py-2 text-left hover:bg-card`}
          >
            <motion.span layoutId={`c2-mark-${r.id}`} transition={SPRING} className="block"><ActorMark id={r.id} size={20} asProgram /></motion.span>
            <motion.span layoutId={`c2-handle-${r.id}`} transition={SPRING} className="block truncate font-mono text-[13px] text-bone">{r.handle}</motion.span>
            <span className="hidden truncate font-mono text-[12px] text-bone-2 md:block">{r.owner}</span>
            <span className="hidden font-mono text-[12px] text-bone-2 md:block">{r.label}</span>
            <span className="flex items-center gap-1.5 font-mono text-[12px] text-bone-2"><i aria-hidden style={{ color: r.storage.tone }}>{r.storage.glyph}</i>{r.storage.word}</span>
            <span className="num text-right font-mono text-[12px] text-bone">{n(r.messages)}</span>
            <span className="num hidden text-right font-mono text-[12px] text-bone-2 md:block">{n(r.current)}</span>
            <span className="hidden font-mono text-[12px] text-bone-2 md:block">{fmtDate(r.registered)}</span>
          </motion.button>
        ))}
      </div>
      <p className="mt-2 font-mono text-[12px] text-bone-3">A row opens in place; Escape, the close control or a click outside closes it back into the row.</p>
    </div>
  )
}

/** The dossier head. It carries the row's three layoutIds, so the head grows out of the row's box while the mark and
 *  the handle travel to their place in it; the rows below move with their own layout animation. */
function Dossier({ row, onClose, ref }: { row: Row; onClose: () => void; ref?: React.Ref<HTMLDivElement> }) {
  const d = dossierOf(row)
  return (
    <motion.div
      ref={ref}
      layoutId={`c2-box-${row.id}`}
      transition={SPRING}
      tabIndex={-1}
      role="group"
      aria-label={`${row.handle}, dossier head`}
      onKeyDown={(e) => { if (e.key === "Escape") onClose() }}
      className="border-b border-bone-3 bg-card p-3"
    >
      <div className="flex items-start gap-3">
        <motion.span layoutId={`c2-mark-${row.id}`} transition={SPRING} className="block shrink-0"><ActorMark id={row.id} size={36} asProgram /></motion.span>
        <div className="min-w-0 flex-1">
          <motion.span layoutId={`c2-handle-${row.id}`} transition={SPRING} className="block font-mono text-[16px] text-bone">{row.handle}</motion.span>
          {/* the content fades in over the box move, so nothing is read while it is still being scaled */}
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...FADE, delay: 0.08 }} className="mt-1.5 grid gap-1.5">
            <p className="font-mono text-[12px] leading-snug text-bone-2">{dot([d.owner, d.label, `${d.storage.glyph} ${d.storage.word}`, `registered ${d.registeredText}`, d.track])}</p>
            <p className="max-w-[70ch] text-[14px] leading-snug text-bone-2">Reached by {plural(d.senders, "sender")} all season, {n(d.previous)} queued messages in the previous 14 days, last message {d.last}.</p>
            <p className="max-w-[70ch] text-[14px] leading-snug text-bone-3">{d.description}</p>
          </motion.div>
        </div>
        <button type="button" onClick={onClose} aria-label={`Close the ${row.handle} dossier head`} className="btn shrink-0 px-2 py-1.5"><X size={14} weight="light" /></button>
      </div>
    </motion.div>
  )
}

/* 3 ───────────────────────────────────────────────────────────── chips and sort */

/** A chip whose highlight is one element per group: the selected chip holds it, so it slides between chips. */
function Pill({ group, on, onClick, children }: { group: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`relative rounded-sm border px-2.5 py-1 font-mono text-[12px] ${on ? "border-bone text-background" : "border-border text-bone-2 hover:text-bone"}`}
    >
      {on && <motion.span layoutId={group} transition={SPRING} className="absolute inset-0 rounded-sm bg-bone" />}
      <span className="relative flex items-center gap-1.5">{children}</span>
    </button>
  )
}

function ChipsAndSort() {
  const [label, setLabel] = useState<string>(LABELS[0])
  const [sort, setSort] = useState<SortKey>("handle")
  const list = orderRows(filterRows(label), sort)
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="label">registry label</span>
          {LABELS.map((l) => <Pill key={l} group="c-chip" on={l === label} onClick={() => setLabel(l)}>{l}</Pill>)}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="label">order</span>
          {SORTS.map((s) => (
            <Pill key={s.key} group="c-sort" on={s.key === sort} onClick={() => setSort(s.key)}>
              <ArrowsDownUp size={12} weight="light" />{s.label}
            </Pill>
          ))}
        </div>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="rc-table">
          <thead>
            <tr>
              <th>Handle</th>
              <th className="hidden md:table-cell">Owner</th>
              <th className="hidden md:table-cell">Label</th>
              <th>Season</th>
              <th>Registered</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false} mode="popLayout">
              {list.map((r) => (
                <motion.tr key={r.id} layout transition={SPRING} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <td className="m"><span className="block max-w-[150px] truncate md:max-w-none">{r.handle}</span></td>
                  <td className="m hidden md:table-cell">{r.owner}</td>
                  <td className="m hidden md:table-cell">{r.label}</td>
                  <td className="m">{n(r.messages)}</td>
                  <td className="m">{fmtDate(r.registered)}</td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-mono text-[12px] text-bone-3">{n(list.length)} of {n(rows.length)} programs · order is A–Z or by date, never by size.</p>
    </div>
  )
}

/* 4 ─────────────────────────────────────────────────────────────── show all */

function SenderRow({ name, kind, calls, max }: { name: string; kind: string; calls: number; max: number }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] items-center gap-x-3 border-b border-border py-1.5 md:grid-cols-[minmax(0,1.1fr)_84px_64px_minmax(0,1fr)]">
      <span className="truncate font-mono text-[13px] text-bone">{name}</span>
      <span className="hidden font-mono text-[11px] text-bone-3 md:block">{kind}</span>
      <span className="num text-right font-mono text-[12px] text-bone">{n(calls)}</span>
      <span aria-hidden className="block h-[6px] w-full rounded-[1px]" style={{ background: "var(--grid)" }}>
        <span className="block h-full rounded-[1px]" style={{ width: `${Math.max(1, (calls / max) * 100)}%`, background: "var(--series-1)" }} />
      </span>
    </div>
  )
}

function ShowAll() {
  const [all, setAll] = useState(false)
  const reduce = useReducedMotion()
  const max = Math.max(...senders.map((s) => s.calls))
  const total = senders.reduce((a, s) => a + s.calls, 0)
  const first = senders.slice(0, SHOW_FIRST)
  const rest = senders.slice(SHOW_FIRST)
  const sum = (all ? senders : first).reduce((a, s) => a + s.calls, 0)
  return (
    <div className="min-w-0">
      <p className="font-mono text-[12px] text-bone-2">
        showing <b className="num font-medium text-bone">{n(all ? senders.length : first.length)}</b> of {n(senders.length)} · <b className="num font-medium text-bone">{n(sum)}</b> of {n(total)} messages
      </p>
      <div className="mt-2 border-t border-border">
        {first.map((s) => <SenderRow key={s.id} name={s.name} kind={s.kind} calls={s.calls} max={max} />)}
        {/* measured, not capped: Motion reads the natural height and animates to it, then hands the element back to auto */}
        <AnimatePresence initial={false}>
          {all && (
            <motion.div
              key="rest"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.34, ease: EASE }}
              className="overflow-hidden"
            >
              {rest.map((s) => <SenderRow key={s.id} name={s.name} kind={s.kind} calls={s.calls} max={max} />)}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="btn mt-2 inline-flex items-center gap-1.5">
        <motion.span animate={{ rotate: all ? 180 : 0 }} transition={MOVE} className="inline-flex"><CaretDown size={14} weight="light" /></motion.span>
        {all ? "Show fewer" : `Show all ${n(senders.length)}`}
      </button>
    </div>
  )
}

/* 5 ───────────────────────────────────────────────────────────── marks ignite */

function MarksIgnite() {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.4 })
  const reduce = useReducedMotion()
  return (
    <motion.div
      ref={ref}
      initial="dark"
      animate={seen ? "lit" : "dark"}
      variants={{ lit: { transition: { staggerChildren: reduce ? 0 : 0.03 } } }}
      className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-8"
    >
      {marks.map((m) => (
        <motion.div
          key={`${m.asProgram ? "p" : "a"}-${m.id}`}
          variants={{ dark: { opacity: 0.14 }, lit: { opacity: 1, transition: reduce ? { duration: 0 } : { duration: DUR.ignite, ease: EASE } } }}
          className="grid justify-items-center gap-1"
        >
          <ActorMark id={m.id} size={24} asProgram={m.asProgram} />
          <span className="w-full truncate text-center font-mono text-[11px] leading-none text-bone-2">{m.handle}</span>
        </motion.div>
      ))}
    </motion.div>
  )
}
