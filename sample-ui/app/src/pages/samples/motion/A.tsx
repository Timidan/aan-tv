import { useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CaretDown, CaretUp } from "@phosphor-icons/react"
import { Bar, BarChart, Cell, XAxis } from "recharts"
import { ActorMark } from "@/components/marks/ActorMark"
import { AnimatedBackground } from "@/components/motion-primitives/animated-background"
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/motion-primitives/disclosure"
import { InView } from "@/components/motion-primitives/in-view"
import { MorphingDialog, MorphingDialogClose, MorphingDialogContainer, MorphingDialogContent, MorphingDialogDescription, MorphingDialogTitle, MorphingDialogTrigger } from "@/components/motion-primitives/morphing-dialog"
import { ChartContainer } from "@/components/ui/chart"
import { TICK, dot } from "@/components/viz"
import { fmtDate, fmtDay, n, plural } from "@/lib/data"
import { Block } from "./frame"
import { BIN_LABELS, DUR, EASE, LABELS, SHOW_FIRST, SORTS, binFill, byDate, dossierOf, filterRows, marks, months, orderRows, rows, season, senders, strip, type Row, type Sender, type SortKey } from "./data"

/* Variant A: Motion Primitives (https://motion-primitives.com), copied by hand into
   @/components/motion-primitives. Every move is the registry component's own; only the transitions are the house
   ones — the critically damped spring below, or EASE. */

const SPRING = { type: "spring", bounce: 0, duration: 0.26 } as const
const GLIDE = { duration: DUR.strike, ease: EASE } as const

/* ---------------------------------------------------------------- 1. linked hover */

const BIN_SAMPLE = [0, 1, 10, 100, 1000]

function LinkedHover() {
  const [day, setDay] = useState<string | null>(null)
  const hit = day ? byDate.get(day) : undefined
  const label = (d: { date: string; interactions: number }) => `${fmtDay(d.date, true)}: ${n(d.interactions)} queued messages`

  return (
    <Block n={1} powered="Motion Primitives: AnimatedBackground, one highlight travelling the calendar strip.">
      <div className="grid gap-4">
        <div>
          <div className="font-mono text-[11px] text-bone-3">queued messages per UTC day</div>
          <ChartContainer config={{ interactions: { label: "Queued messages", color: "var(--series-1)" } }} className="aspect-auto h-[120px] w-full" initialDimension={{ width: 640, height: 120 }}>
            <BarChart
              data={season}
              margin={{ left: 0, right: 28, top: 4, bottom: 0 }}
              onMouseMove={(s: { activeLabel?: string | number }) => setDay(s?.activeLabel == null ? null : String(s.activeLabel))}
              onMouseLeave={() => setDay(null)}
            >
              <XAxis dataKey="date" tickFormatter={(d) => fmtDay(String(d))} minTickGap={48} tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={TICK} />
              <Bar dataKey="interactions" isAnimationActive={false}>
                {season.map((r) => <Cell key={r.date} fill={r.date === day ? "var(--aan-bone)" : "var(--series-1)"} fillOpacity={r.partial ? 0.45 : 1} />)}
              </Bar>
            </BarChart>
          </ChartContainer>
        </div>

        <div className="grid gap-1.5">
          {months.map((m) => (
            <div key={m.key} className="grid grid-cols-[28px_repeat(31,minmax(0,1fr))] items-center gap-[2px]">
              <span className="font-mono text-[11px] text-bone-3">{m.label}</span>
              {m.cells.map((c, i) => c
                ? (
                  <button
                    key={c.date}
                    type="button"
                    aria-label={label(c)}
                    onMouseEnter={() => setDay(c.date)}
                    onMouseLeave={() => setDay(null)}
                    onFocus={() => setDay(c.date)}
                    onBlur={() => setDay(null)}
                    className="aspect-square w-full rounded-[1px]"
                    style={{ background: binFill(c.interactions), boxShadow: c.date === day ? "inset 0 0 0 1px var(--aan-bone)" : undefined }}
                  />
                )
                : <span key={`${m.key}-empty-${i}`} aria-hidden className="aspect-square w-full" />)}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-bone-2">
            {BIN_LABELS.map((l, i) => (
              <span key={l} className="flex items-center gap-1.5">
                <i aria-hidden className="size-2.5 rounded-[1px]" style={{ background: binFill(BIN_SAMPLE[i]) }} />{l}
              </span>
            ))}
            <span className="text-bone-3">queued messages, log bins</span>
          </div>
        </div>

        <div>
          <div className="font-mono text-[11px] text-bone-3">newest 28 days</div>
          <div className="mt-1 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-[2px] sm:grid-cols-[repeat(28,minmax(0,1fr))]">
            <AnimatedBackground
              enableHover
              defaultValue={day ?? ""}
              onValueChange={(id) => setDay(id || null)}
              transition={SPRING}
              className="rounded-[1px] bg-bone/15 ring-1 ring-bone ring-inset"
            >
              {strip.map((r) => (
                <button
                  key={r.date}
                  data-id={r.date}
                  type="button"
                  aria-label={label(r)}
                  onFocus={() => setDay(r.date)}
                  onBlur={() => setDay(null)}
                  className="aspect-square w-full items-center justify-center rounded-[1px] bg-card font-mono text-[10px] leading-none text-bone-2"
                >
                  {Number(r.date.slice(8, 10))}
                </button>
              ))}
            </AnimatedBackground>
          </div>
        </div>

        <p className="font-mono text-[12px] text-bone-2">
          {hit ? dot([fmtDay(hit.date, true), `${n(hit.interactions)} queued messages`, ...(hit.partial ? ["partial day"] : [])]) : "No day hovered."}
        </p>
      </div>
    </Block>
  )
}

/* ---------------------------------------------------------------- 2. row to dossier */

const COLS = "grid-cols-[20px_minmax(88px,1.1fr)_minmax(84px,1fr)_minmax(64px,0.7fr)_minmax(104px,0.9fr)_56px_48px_68px]"

function DossierRow({ row }: { row: Row }) {
  const d = dossierOf(row)
  return (
    <MorphingDialog transition={{ type: "spring", bounce: 0, duration: 0.38 }}>
      <MorphingDialogTrigger
        ariaLabel={`Open the dossier head for ${row.handle}`}
        className="block w-full border-b border-border text-left hover:bg-card focus-visible:bg-card"
      >
        <span className={`grid ${COLS} items-center gap-x-3 px-1 py-2`}>
          <motion.span layoutId={`a2-mark-${row.id}`} className="inline-flex"><ActorMark id={row.id} size={20} asProgram /></motion.span>
          <motion.span layoutId={`a2-handle-${row.id}`} className="block truncate font-mono text-[13px] text-bone">{row.handle}</motion.span>
          <span className="truncate font-mono text-[12px] text-bone-2">{row.owner}</span>
          <span className="truncate text-[13px] text-bone-2">{row.label}</span>
          <span className="truncate text-[13px] text-bone-2"><i aria-hidden style={{ color: row.storage.tone }}>{row.storage.glyph}</i> {row.storage.word}</span>
          <span className="num text-right font-mono text-[12px] text-bone">{n(row.messages)}</span>
          <span className="num text-right font-mono text-[12px] text-bone-2">{n(row.current)}</span>
          <span className="text-right font-mono text-[12px] text-bone-2">{fmtDate(row.registered)}</span>
        </span>
      </MorphingDialogTrigger>

      <MorphingDialogContainer>
        <MorphingDialogContent className="relative w-[min(560px,calc(100vw-32px))] border border-border bg-card p-5">
          <div className="flex items-start gap-3 pr-8">
            <motion.span layoutId={`a2-mark-${row.id}`} className="inline-flex shrink-0"><ActorMark id={row.id} size={36} asProgram /></motion.span>
            <div className="min-w-0">
              <MorphingDialogTitle>
                <motion.span layoutId={`a2-handle-${row.id}`} className="block truncate font-mono text-[18px] text-bone">{row.handle}</motion.span>
              </MorphingDialogTitle>
              <p className="mt-1 font-mono text-[12px] leading-snug text-bone-2">{dot([d.owner, d.label, d.storage.word, `registered ${d.registeredText}`, d.track])}</p>
            </div>
          </div>
          <MorphingDialogDescription className="mt-3" variants={{ initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }}>
            <p className="text-[14px] leading-snug text-bone">
              {plural(d.senders, "sender")} queued {n(d.messages)} messages this season: {n(d.current)} in the last 14 days, {n(d.previous)} in the 14 before.{" "}
              {d.last === "none recorded" ? "No last message is recorded." : `The last arrived on ${d.last}.`}
            </p>
            <p className="mt-2 text-[13px] leading-snug text-bone-2">{d.description}</p>
          </MorphingDialogDescription>
          <MorphingDialogClose className="top-4 right-4 text-bone-2 hover:text-bone" />
        </MorphingDialogContent>
      </MorphingDialogContainer>
    </MorphingDialog>
  )
}

function RowToDossier() {
  return (
    <Block n={2} powered="Motion Primitives: MorphingDialog, with layoutIds on the mark and the handle so they travel.">
      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="font-mono text-[11px] text-bone-3">queued messages, season and last 14 days</div>
          <div className={`mt-1 grid ${COLS} gap-x-3 border-b border-border px-1 pb-1.5 font-mono text-[11px] text-bone-3`}>
            <span />
            <span>Handle</span>
            <span>Owner</span>
            <span>Label</span>
            <span>Storage</span>
            <span className="text-right">Season</span>
            <span className="text-right">14 d</span>
            <span className="text-right">Registered</span>
          </div>
          <ul>{rows.map((r) => <li key={r.id}><DossierRow row={r} /></li>)}</ul>
        </div>
      </div>
    </Block>
  )
}

/* ---------------------------------------------------------------- 3. chips and sort */

function ChipsAndSort() {
  const [label, setLabel] = useState<string>("All")
  const [sort, setSort] = useState<SortKey>("handle")
  const list = orderRows(filterRows(label), sort)

  return (
    <Block n={3} powered="Motion Primitives: AnimatedBackground for both highlights · Motion engine: layout and presence for the rows, since AnimatedGroup keys children by index.">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap gap-1.5">
          <AnimatedBackground defaultValue={label} onValueChange={(id) => id && setLabel(id)} transition={SPRING} className="rounded-sm bg-bone">
            {LABELS.map((l) => (
              <button key={l} data-id={l} type="button" aria-pressed={label === l} className={`rounded-sm border border-border px-2.5 py-1 font-mono text-[12px] ${label === l ? "text-background" : "text-bone-2"}`}>
                {l}
              </button>
            ))}
          </AnimatedBackground>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <AnimatedBackground defaultValue={sort} onValueChange={(id) => id && setSort(id as SortKey)} transition={SPRING} className="rounded-sm bg-bone">
            {SORTS.map((s) => (
              <button key={s.key} data-id={s.key} type="button" aria-pressed={sort === s.key} className={`rounded-sm border border-border px-2.5 py-1 font-mono text-[12px] ${sort === s.key ? "text-background" : "text-bone-2"}`}>
                {s.label}
              </button>
            ))}
          </AnimatedBackground>
        </div>
      </div>

      <p className="mt-2 font-mono text-[12px] text-bone-2">{plural(list.length, "program")} · {label === "All" ? "every label" : label} · {SORTS.find((s) => s.key === sort)!.label}</p>

      <ul className="mt-1">
        <AnimatePresence initial={false}>
          {list.map((r) => (
            <motion.li key={r.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={GLIDE} className="overflow-hidden border-b border-border">
              <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-1 py-2 sm:grid-cols-[20px_minmax(0,1.1fr)_minmax(0,0.8fr)_72px_64px]">
                <ActorMark id={r.id} size={20} asProgram />
                <span className="truncate font-mono text-[13px] text-bone">{r.handle}</span>
                <span className="col-start-2 truncate text-[13px] text-bone-2 sm:col-start-auto">{r.label}</span>
                <span className="row-start-1 row-end-2 col-start-3 text-right font-mono text-[12px] text-bone-2 sm:row-auto sm:col-auto">{fmtDate(r.registered)}</span>
                <span className="num col-start-3 text-right font-mono text-[12px] text-bone sm:col-auto">{n(r.messages)}</span>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Block>
  )
}

/* ---------------------------------------------------------------- 4. show all */

const sum = (xs: Sender[]) => xs.reduce((a, s) => a + s.calls, 0)
const TOP = Math.max(...senders.map((s) => s.calls))

function SenderRow({ s }: { s: Sender }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border px-1 py-1.5 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)_110px_56px]">
      <span className="truncate font-mono text-[13px] text-bone">{s.name}</span>
      <span className="truncate text-[13px] text-bone-2">{s.kind}</span>
      <span aria-hidden className="block h-2 w-full rounded-[1px]" style={{ background: "var(--grid)" }}>
        <span className="block h-full rounded-[1px]" style={{ width: `max(3px, ${(s.calls / TOP) * 100}%)`, background: "var(--series-1)" }} />
      </span>
      <span className="num text-right font-mono text-[12px] text-bone">{n(s.calls)}</span>
    </li>
  )
}

function ShowAll() {
  const [open, setOpen] = useState(false)
  const head = senders.slice(0, SHOW_FIRST), rest = senders.slice(SHOW_FIRST)
  const all = sum(senders)

  return (
    <Block n={4} powered="Motion Primitives: Disclosure, DisclosureContent animating its measured height.">
      <p className="font-mono text-[12px] text-bone-2">showing {n(open ? senders.length : head.length)} of {n(senders.length)} · {n(open ? all : sum(head))} of {n(all)} messages</p>
      <ul className="mt-2">{head.map((s) => <SenderRow key={s.id} s={s} />)}</ul>
      <Disclosure open={open} onOpenChange={setOpen} transition={{ duration: 0.32, ease: EASE }}>
        <DisclosureContent>
          <ul>{rest.map((s) => <SenderRow key={s.id} s={s} />)}</ul>
        </DisclosureContent>
        <DisclosureTrigger>
          <button type="button" className="mt-2 inline-flex items-center gap-1.5 rounded-sm border border-border px-2.5 py-1 font-mono text-[12px] text-bone-2 hover:text-bone">
            {open ? <>Show fewer <CaretUp size={13} weight="light" /></> : <>Show all {n(senders.length)} <CaretDown size={13} weight="light" /></>}
          </button>
        </DisclosureTrigger>
      </Disclosure>
    </Block>
  )
}

/* ---------------------------------------------------------------- 5. marks ignite */

function MarksIgnite() {
  return (
    <Block n={5} powered="Motion Primitives: InView, once through its viewOptions, staggering the marks 30 ms apart.">
      {/* `once` is InView's own prop, but it latches on the container's mount animation; useInView's own `once` is the one that waits for the block. */}
      <InView as="div" viewOptions={{ once: true, amount: 0.3 }} variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.03 } } }}>
        <ul className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-8">
          {marks.map((m) => (
            <motion.li
              key={`${m.id}-${m.asProgram}`}
              variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { duration: DUR.ignite, ease: EASE } } }}
              className="grid min-w-0 justify-items-center gap-1"
            >
              <ActorMark id={m.id} size={24} asProgram={m.asProgram} />
              <span className="w-full truncate text-center font-mono text-[11px] text-bone-2">{m.handle}</span>
            </motion.li>
          ))}
        </ul>
      </InView>
    </Block>
  )
}

/** Variant A: Motion Primitives. */
export function VariantA() {
  return (
    <>
      <LinkedHover />
      <RowToDossier />
      <ChipsAndSort />
      <ShowAll />
      <MarksIgnite />
    </>
  )
}
