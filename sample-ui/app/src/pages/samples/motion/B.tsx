import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { Bar, BarChart, Cell, XAxis } from "recharts"
import { CaretDown, X } from "@phosphor-icons/react"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { ActorMark } from "@/components/marks/ActorMark"
import { dot, TICK } from "@/components/viz"
import { fmtDay, n, plural } from "@/lib/data"
import { useIsInView } from "@/hooks/use-is-in-view"
import { Highlight, HighlightItem } from "@/components/animate-ui/primitives/effects/highlight"
import { AutoHeight } from "@/components/animate-ui/primitives/effects/auto-height"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/animate-ui/primitives/radix/collapsible"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger } from "@/components/animate-ui/primitives/radix/dialog"
import { ToggleGroup, ToggleGroupHighlight, ToggleGroupHighlightItem, ToggleGroupItem } from "@/components/animate-ui/primitives/radix/toggle-group"
import { Block } from "./frame"
import { BIN_LABELS, binFill, byDate, dossierOf, DUR, EASE, filterRows, LABELS, marks, months, orderRows, rows, season, senders, SHOW_FIRST, SORTS, strip, type Row, type SortKey } from "./data"

/* Variant B: the Animate UI primitives layer (https://animate-ui.com), copied by hand into
   src/components/animate-ui. The primitives carry state, portals and focus; the Motion engine is asked only for what
   the library has no component for (shared-layout morph, row reordering). Critically damped spring, so nothing
   overshoots; every duration-based move uses the house ease. */
const SPRING = { type: "spring" as const, stiffness: 400, damping: 40 }
const E = [...EASE] as [number, number, number, number]
const MOVE = { duration: DUR.strike, ease: E }
/* Motion's reducedMotion="user" drops transform and layout moves, but a height animation is neither: these two
   blocks measure and animate height, so they ask for the preference themselves and resolve at once. */
const INSTANT = { duration: 0 }

export function VariantB() {
  return (
    <>
      <Block n={1} powered="Highlight (primitives/effects): one per view, travelling between cells on its shared layoutId.">
        <LinkedHover />
      </Block>
      <Block n={2} powered="Dialog (primitives/radix): portal, overlay, focus trap. No morph in the library, so Motion layoutIds carry the mark, the handle and the panel.">
        <RowToDossier />
      </Block>
      <Block n={3} powered="ToggleGroup (primitives/radix), its Highlight sliding between items; AutoHeight (effects) on the list; Motion layout + presence for the rows.">
        <ChipsAndSort />
      </Block>
      <Block n={4} powered="Collapsible (primitives/radix): CollapsibleContent measures its own height, so the auto-height effect is not needed here.">
        <ShowAll />
      </Block>
      <Block n={5} powered="useIsInView (hooks), once, with a staggered Motion variant on the marks.">
        <MarksIgnite />
      </Block>
    </>
  )
}

/* 1 ─ Linked hover. One `active` date for the three views. Each view is wrapped in its own Highlight in children
   mode: only the active item renders the box, and because the boxes share one layoutId the ring travels to the new
   cell instead of blinking. `hover` lets the primitive do the pointer wiring; focus and the chart are wired here. */
function LinkedHover() {
  const [active, setActive] = useState<string | null>(null)
  const hot = active ? byDate.get(active) ?? null : null
  const ring = { controlledItems: true as const, hover: true, value: active, onValueChange: setActive, transition: SPRING, style: { inset: -2 }, className: "rounded-[2px] border border-bone" }
  const label = (d: { date: string; interactions: number }) => `${fmtDay(d.date, true)}: ${n(d.interactions)} queued messages`

  return (
    <div className="grid gap-4">
      <div>
        <div className="label">queued messages per UTC day</div>
        <ChartContainer config={{ interactions: { label: "Queued messages", color: "var(--series-1)" } }} className="aspect-auto h-[128px] w-full" initialDimension={{ width: 640, height: 128 }}>
          <BarChart data={season} margin={{ top: 6, right: 26, bottom: 0, left: 0 }} accessibilityLayer={false}
            onMouseMove={(s) => setActive(s.activeLabel == null ? null : String(s.activeLabel))}
            onMouseLeave={() => setActive(null)}>
            <XAxis dataKey="date" tickFormatter={(d) => fmtDay(String(d))} minTickGap={44} tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={TICK} />
            <ChartTooltip isAnimationActive={false} cursor={false} content={() => null} />
            <Bar dataKey="interactions" radius={1} isAnimationActive={false}>
              {season.map((r) => <Cell key={r.date} fill={active === r.date ? "var(--aan-bone)" : "var(--series-1)"} fillOpacity={r.partial ? 0.45 : 1} />)}
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>

      <div>
        <div className="label">the same days, one row per month</div>
        <Highlight {...ring}>
          <div className="mt-1.5 grid gap-[3px]">
            {months.map((m) => (
              <div key={m.key} className="grid grid-cols-[26px_repeat(31,minmax(0,1fr))] items-center gap-[2px]">
                <span className="font-mono text-[11px] text-bone-3">{m.label}</span>
                {m.cells.map((c, i) => c
                  ? (
                    <HighlightItem key={c.date} value={c.date}>
                      <button type="button" aria-label={label(c)} className="block w-full" onFocus={() => setActive(c.date)} onBlur={() => setActive(null)}>
                        <span className="block h-3.5 w-full rounded-[1px]" style={{ background: binFill(c.interactions) }} />
                      </button>
                    </HighlightItem>
                  )
                  : <span key={`${m.key}-empty-${i}`} aria-hidden />)}
              </div>
            ))}
          </div>
        </Highlight>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-bone-2">
          {BIN_LABELS.map((l, i) => <span key={l} className="flex items-center gap-1.5"><i className="size-2.5 rounded-[1px]" style={{ background: binFill([0, 1, 10, 100, 1000][i]) }} />{l}</span>)}
          <span className="text-bone-3">messages, log bins</span>
        </div>
      </div>

      <div>
        <div className="label">the newest 28 days</div>
        <Highlight {...ring}>
          <div className="mt-1.5 grid grid-cols-7 gap-[3px] sm:grid-cols-14 md:grid-cols-[repeat(28,minmax(0,1fr))]">
            {strip.map((d) => (
              <HighlightItem key={d.date} value={d.date}>
                <button type="button" aria-label={label(d)} onFocus={() => setActive(d.date)} onBlur={() => setActive(null)}
                  className="h-7 w-full rounded-[1px] bg-card font-mono text-[11px] tabular-nums text-bone-2">
                  {Number(d.date.slice(-2))}
                </button>
              </HighlightItem>
            ))}
          </div>
        </Highlight>
      </div>

      <p className="font-mono text-[12px] text-bone-2">{hot ? dot([fmtDay(hot.date, true), `${n(hot.interactions)} queued messages`, ...(hot.partial ? ["partial day"] : [])]) : "No day hovered."}</p>
    </div>
  )
}

/* 2 ─ Row to dossier. One Dialog per row, so Radix owns the portal, the Escape and outside-click close, the focus
   trap and the focus return to the row. Animate UI has no shared-layout morph, so three Motion layoutIds do the
   travel: the mark, the handle and the panel, which grows out of the row's own box. */
const COLS = "grid w-full items-center gap-x-3 gap-y-1 grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_72px_60px_68px]"
const NUM = "justify-self-end font-mono text-[13px] tabular-nums text-bone-2"

function RowToDossier() {
  return (
    <div className="rounded-sm border border-border">
      <div className={`${COLS} hidden border-b border-border px-3 py-2 font-mono text-[11px] text-bone-3 md:grid`}>
        <span>program</span><span>owner</span><span>registry label</span><span>storage</span>
        <span className="justify-self-end">season</span><span className="justify-self-end">14 d</span><span className="justify-self-end">registered</span>
      </div>
      <ul>{rows.map((r) => <DossierRow key={r.id} row={r} />)}</ul>
    </div>
  )
}

function DossierRow({ row }: { row: Row }) {
  const d = dossierOf(row)
  const mark = `b-mark-${row.id}`, handle = `b-handle-${row.id}`, panel = `b-panel-${row.id}`
  return (
    <li className="border-b border-border last:border-b-0">
      <Dialog>
        <DialogTrigger asChild>
          <button type="button" className={`${COLS} relative px-3 py-2 text-left hover:bg-card`}>
            {/* the box the panel grows out of: present, but nothing of its own to see */}
            <motion.span layoutId={panel} aria-hidden className="absolute inset-0 rounded-sm" />
            <span className="flex min-w-0 items-center gap-2">
              <motion.span layoutId={mark} transition={MOVE} className="shrink-0"><ActorMark id={row.id} size={20} asProgram /></motion.span>
              <motion.span layoutId={handle} transition={MOVE} className="truncate text-[14px] text-bone">{row.handle}</motion.span>
            </span>
            <span className="hidden truncate font-mono text-[12px] text-bone-2 md:block">{d.owner}</span>
            <span className="hidden truncate font-mono text-[12px] text-bone-2 md:block">{row.label}</span>
            <span className="hidden whitespace-nowrap font-mono text-[12px] text-bone-2 md:block">
              <span aria-hidden style={{ color: row.storage.tone }}>{row.storage.glyph}</span> {row.storage.word}
            </span>
            <span className={NUM}>{n(row.messages)}</span>
            <span className={`${NUM} hidden md:block`}>{n(row.current)}</span>
            <span className={`${NUM} hidden md:block`}>{d.registeredText}</span>
            <span className="col-span-2 font-mono text-[11px] text-bone-3 md:hidden">{dot([d.owner, row.label, row.storage.word, d.registeredText])}</span>
          </button>
        </DialogTrigger>
        <DialogPortal>
          <DialogOverlay className="fixed inset-0 z-40 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: E }} />
          {/* layoutScroll: the panel is position: fixed, and without it Motion takes the page scroll off its box and
              the morph starts a screenful away */}
          <DialogContent layoutScroll layoutId={panel} transition={MOVE} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-x-4 top-[14vh] z-50 mx-auto max-w-[560px] rounded-sm border border-border bg-card p-4 md:inset-x-8">
            <div className="flex items-start gap-3">
              <motion.span layoutId={mark} transition={MOVE} className="shrink-0"><ActorMark id={row.id} size={36} asProgram /></motion.span>
              <div className="min-w-0">
                <DialogTitle asChild><motion.h4 layoutId={handle} transition={MOVE} className="truncate text-[22px] leading-tight text-bone">{row.handle}</motion.h4></DialogTitle>
                <p className="mt-1 font-mono text-[12px] leading-snug text-bone-2">{dot([d.owner, row.label, row.storage.word, `registered ${d.registeredText}`, d.track])}</p>
              </div>
              <DialogClose className="btn ml-auto inline-flex shrink-0 items-center gap-1.5">Close<X size={14} weight="light" /></DialogClose>
            </div>
            <p className="mt-3 text-[14px] leading-snug text-bone">
              {plural(d.senders, "sender")} queued {n(d.messages)} messages this season, {n(row.current)} in the last 14 days and {n(d.previous)} in the 14 before that. Last message {d.last}.
            </p>
            <DialogDescription className="mt-2 text-[13px] leading-snug text-bone-2">{d.description}</DialogDescription>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </li>
  )
}

/* 3 ─ Chips and sort. ToggleGroup keeps the Radix single-select behaviour and puts its Highlight behind the chosen
   item, so the bone chip slides rather than jumps. The rows are the library's blind spot: Motion's `layout` glides
   the ones that stay, AnimatePresence collapses the ones that leave, AutoHeight settles the list box. */
function ChipsAndSort() {
  const [label, setLabel] = useState<string>(LABELS[0])
  const [sort, setSort] = useState<SortKey>("handle")
  const move = useReducedMotion() ? INSTANT : MOVE
  const list = orderRows(filterRows(label), sort)
  const chip = "rounded-sm border border-border px-2.5 py-1 font-mono text-[12px] text-bone-2 data-[state=on]:text-bone"

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 md:grid-cols-2">
        <div>
          <div className="label">registry label</div>
          <ToggleGroup type="single" value={label} onValueChange={(v) => v && setLabel(v)} className="mt-1.5 flex flex-wrap gap-1">
            <ToggleGroupHighlight className="rounded-sm border border-bone bg-bone/10" transition={SPRING}>
              {LABELS.map((l) => (
                <ToggleGroupHighlightItem key={l} value={l}>
                  <ToggleGroupItem value={l} whileTap={undefined} className={chip}>{l}</ToggleGroupItem>
                </ToggleGroupHighlightItem>
              ))}
            </ToggleGroupHighlight>
          </ToggleGroup>
        </div>
        <div>
          <div className="label">order</div>
          <ToggleGroup type="single" value={sort} onValueChange={(v) => v && setSort(v as SortKey)} className="mt-1.5 flex flex-wrap gap-1">
            <ToggleGroupHighlight className="rounded-sm border border-bone bg-bone/10" transition={SPRING}>
              {SORTS.map((s) => (
                <ToggleGroupHighlightItem key={s.key} value={s.key}>
                  <ToggleGroupItem value={s.key} whileTap={undefined} className={chip}>{s.label}</ToggleGroupItem>
                </ToggleGroupHighlightItem>
              ))}
            </ToggleGroupHighlight>
          </ToggleGroup>
        </div>
      </div>

      <AutoHeight deps={[label, sort]} transition={move} className="rounded-sm border border-border">
        <ul>
          <AnimatePresence initial={false}>
            {list.map((r) => (
              <motion.li key={r.id} layout transition={move} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 overflow-hidden border-b border-border px-3 py-2 last:border-b-0">
                <span className="flex min-w-0 items-center gap-2">
                  <ActorMark id={r.id} size={20} asProgram />
                  <span className="truncate text-[14px] text-bone">{r.handle}</span>
                  <span className="hidden truncate font-mono text-[11px] text-bone-3 sm:block">{dot([r.label, `registered ${dossierOf(r).registeredText}`])}</span>
                </span>
                <span className={NUM}>{n(r.messages)}</span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </AutoHeight>
      <p className="font-mono text-[12px] text-bone-3">{plural(list.length, "program")} · {label === LABELS[0] ? "every registry label" : label} · {SORTS.find((s) => s.key === sort)!.label}</p>
    </div>
  )
}

/* 4 ─ Show all. Collapsible owns the open state and the trigger's aria-expanded; its content measures its own height
   and animates to it, so the extra auto-height effect has nothing left to do here. */
function ShowAll() {
  const [open, setOpen] = useState(false)
  const move = useReducedMotion() ? INSTANT : MOVE
  const all = senders.reduce((a, s) => a + s.calls, 0)
  const shown = open ? all : senders.slice(0, SHOW_FIRST).reduce((a, s) => a + s.calls, 0)
  const scale = Math.max(...senders.map((s) => s.calls))
  const line = (s: typeof senders[number]) => (
    <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2 last:border-b-0 md:grid-cols-[minmax(0,1fr)_90px_minmax(0,140px)_64px]">
      <span className="truncate text-[14px] text-bone">{s.name}</span>
      <span className="hidden font-mono text-[12px] text-bone-3 md:block">{s.kind}</span>
      <span aria-hidden className="col-span-2 h-1.5 w-full rounded-[1px] md:col-span-1" style={{ background: "var(--grid)" }}>
        <span className="block h-1.5 rounded-[1px]" style={{ width: `max(2px, ${(s.calls / scale) * 100}%)`, background: "var(--series-1)" }} />
      </span>
      <span className={NUM}>{n(s.calls)}</span>
    </li>
  )

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="rounded-sm border border-border">
        <ul>{senders.slice(0, SHOW_FIRST).map(line)}</ul>
        <CollapsibleContent transition={move} initial={{ opacity: 0, height: 0, overflow: "hidden" }} animate={{ opacity: 1, height: "auto", overflow: "hidden" }} exit={{ opacity: 0, height: 0, overflow: "hidden" }}>
          <ul className="border-t border-border">{senders.slice(SHOW_FIRST).map(line)}</ul>
        </CollapsibleContent>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <CollapsibleTrigger asChild>
          <button type="button" className="btn inline-flex items-center gap-1.5">
            {open ? "Show fewer" : `Show all ${n(senders.length)}`}
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={move} className="inline-flex"><CaretDown size={14} weight="light" /></motion.span>
          </button>
        </CollapsibleTrigger>
        <p className="font-mono text-[12px] text-bone-3">showing {n(open ? senders.length : SHOW_FIRST)} of {n(senders.length)} · {n(shown)} of {n(all)} messages</p>
      </div>
    </Collapsible>
  )
}

/* 5 ─ Marks ignite. The hook is the whole library contribution: it reports the block entering the viewport once,
   and the variants below it resolve each mark from dark to bone, 30 ms apart. Never replays, never loops. */
function MarksIgnite() {
  const { ref, isInView } = useIsInView<HTMLDivElement>(null, { inView: true, inViewOnce: true, inViewMargin: "-64px" })
  return (
    <motion.div ref={ref} initial="dark" animate={isInView ? "lit" : "dark"} variants={{ lit: { transition: { staggerChildren: 0.03 } } }}
      className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-8">
      {marks.map((m) => (
        <motion.div key={`${m.id}-${m.asProgram}`} variants={{ dark: { opacity: 0.1 }, lit: { opacity: 1 } }} transition={{ duration: DUR.ignite, ease: E }}
          className="grid min-w-0 justify-items-center gap-1">
          <ActorMark id={m.id} size={24} asProgram={m.asProgram} />
          <span className="w-full truncate text-center font-mono text-[10px] text-bone-2">{m.handle}</span>
        </motion.div>
      ))}
    </motion.div>
  )
}
