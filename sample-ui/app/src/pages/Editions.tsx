import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import { Bank, CalendarBlank, ChartBar, Cube, Hourglass, Robot } from "@phosphor-icons/react"
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts"
import { Crumb, Ext, PageMeta, Shell, Unavailable } from "@/Shell"
import { DayBars, Figures, Panel, RowBars, Segmented, type Figure } from "@/components/analytics"
import { ActorMark } from "@/components/marks/ActorMark"
import { ListSkeleton, Skel } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CompositionBar, Info, Row, TICK, dateRef } from "@/components/viz"
import { CAPTURE_ID, explorerUrl, useExplorer, useJson } from "@/lib/api"
import { Letters } from "@/components/motion"
import { Bars } from "@/pages/detail"
import { S, fmtDay, kindOf, n, plural, programPath } from "@/lib/data"
import { subscan, varaExplorer } from "@/lib/vara"

/* The daily edition. One per accepted capture, published the morning after the day it reports: what the record holds
   for that day, what changed since the previous edition, and where every figure came from. Core writes each edition
   once, when its capture is accepted, and stores it with the capture; this page only shows what was stored, so an
   edition is never edited after it is published. A read that failed is shown as unavailable, never as a quiet zero.

   The page is laid out as a briefing: the editions to switch between, the day's figures, the day drawn hour by hour
   beside the gap it sits in, the three front-page calls, then the detail behind tabs. */

export type DaySummary = { day: string; messages: number; by_hour: number[]; distinct_senders: number; distinct_recipients: number; by_kind: Record<string, number>; recipients: { id: string; messages: number; senders: number }[]; senders: { id: string; messages: number; recipients: number }[] }
type Line = { title: string; detail: string; id?: string; program?: boolean; href?: string }
type Gap = { from: string; to: string; days: number }
export type Reading = { label: string; value: string; change: string | null; deadline: string | null; href: string | null }
export type Edition = {
  method: string; number: number; captured_at: string; day: string; title: string; lede: string
  predecessor: { capture_id: string; captured_at: string } | null
  hours: number[] | null
  on_day: { quiet: boolean; recipients: { id: string; handle: string; messages: number }[]; announcements: Line[]; reviews: Line[]; registrations: Line[] }
  since: null | { quiet: boolean; range: string; stats: { label: string; value: number; href: string }[]; programs: Line[]; wallets: Line[]; reviews: Line[]; announcements: Line[]; accounts: Line[]; counts: Line[]; footer: string }
  state: { coverage_start: string; coverage_end: string; finalized_block: number }
  // method edition-2 onwards; earlier editions were stored without these
  check?: { checked_at: string; next_check_at: string }
  silence?: null | { days: number; since: string; rank: number; of: number; earlier: Gap[] }
  wake?: null | { days: number; ts: string; sender: { id: string; handle: string }; program: { id: string; handle: string } | null; href: string }
  readings?: Reading[]
  archive?: null | { date: string; rule: "same-date" | "busiest"; title: string; detail: string; href: string }
  // the three front-page calls; editions stored before them are given calls built from their readings and lede
  calls?: { treasury: Line[]; chain: Line[]; agents: Line[] }
}

const isTreasury = (r: Reading) => r.label.startsWith("Referendum") || r.label.startsWith("Treasury")
const asLine = (r: Reading): Line => ({ title: r.label, detail: readingDetail(r), href: r.href ?? undefined })
/** The stored calls, or for an older edition the nearest equivalent from what it did store. */
function callsOf(e: Edition): NonNullable<Edition["calls"]> {
  if (e.calls) return e.calls
  const readings = e.readings ?? []
  const agents: Line[] = []
  if (e.wake) agents.push({ title: `First message in ${n(e.wake.days)} days`, detail: `${e.wake.sender.handle} to ${e.wake.program?.handle ?? "a program"}`, href: e.wake.href })
  if (e.silence) agents.push({ title: `No message for ${n(e.silence.days)} days`, detail: silenceContext(e.silence) })
  if (!agents.length) agents.push(...e.on_day.recipients.slice(0, 3).map((r) => ({ title: r.handle, detail: `${n(r.messages)} messages received`, id: r.id, program: true, href: programPath(r.id) ?? undefined })))
  return { treasury: readings.filter(isTreasury).map(asLine), chain: readings.filter((r) => !isTreasury(r)).map(asLine), agents }
}
const CALLS = [["treasury", "Treasury and OpenGov", "/treasury", Bank], ["chain", "Chain and Vara.eth", "/chain", Cube], ["agents", "Agent Network", "/network", Robot]] as const

const span = (g: Gap) => `${fmtDay(g.from)} to ${fmtDay(g.to)}`
/** The current gap against the season's earlier ones, by their dates: the day counts stay in the lede, measured one way. */
export function silenceContext(s: NonNullable<Edition["silence"]>) {
  const longer = s.earlier.slice(0, s.rank - 1)
  if (!longer.length) return "No gap this season has run longer."
  if (longer.length === 1) return `Only one gap this season ran longer, ${span(longer[0]!)}, and it ended with new messages.`
  return `${n(longer.length)} gaps this season ran longer, the longest ${span(longer[0]!)}; each ended with new messages.`
}
/** The edition's readings, decided and dated ones first, at most `max`. */
export function topReadings(rows: Reading[] | undefined, max: number) {
  const rank = (r: Reading) => (r.deadline ? 0 : r.label.startsWith("Referendum") ? 1 : r.label.startsWith("Treasury") ? 2 : 3)
  return [...(rows ?? [])].sort((a, b) => rank(a) - rank(b)).slice(0, max)
}
export const readingDetail = (r: Reading) => [r.value, r.change, r.deadline && `decision closes about ${fmtDay(r.deadline.slice(0, 10))}`].filter(Boolean).join(" · ")
/** "26 Oct around 02:15 UTC": the capture runs once a day, so the next check is a time of day, not a promise. */
export const nextCheck = (iso: string) => `${fmtDay(iso.slice(0, 10))} around ${iso.slice(11, 16)} UTC`
type Editions = { items: { capture_id: string; number: number; day: string; title: string; captured_at: string }[] }
const stamp = (iso: string) => `${fmtDay(iso.slice(0, 10), true)} ${iso.slice(11, 16)} UTC`
const li = "flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[14px]"
const link = "hover:text-bone hover:underline"
const hh = (h: number) => String(h).padStart(2, "0")
const hour = (h: number) => `${hh(h)}:00–${hh(h + 1)}:00`
const HOURS = Array.from({ length: 24 }, (_, h) => hour(h))

/** Stored lines as written at generation: an actor mark when the line names one, a link when it had one. */
function Lines({ rows, label, info, empty, className = "mt-1" }: { rows: Line[]; label?: string; info?: ReactNode; empty?: ReactNode; className?: string }) {
  if (!rows.length && !empty) return null
  return <div className={label ? "mt-4 first:mt-0" : "mt-3 first:mt-0"}>
    {label && <div className="label flex items-center gap-1">{label}{info && <Info label={label}>{info}</Info>}</div>}
    {rows.length ? <ul className={`${className} divide-y divide-border`}>{rows.map((x, k) => <li key={`${x.id ?? ""}-${k}`} className={li}>
      {x.id && <ActorMark id={x.id} size={18} asProgram={x.program} />}
      {x.href ? <Link className="text-bone hover:underline" to={x.href}>{x.title}</Link> : <span className="text-bone">{x.title}</span>}
      <span className="font-mono text-[12px] text-bone-2">{x.detail}</span>
    </li>)}</ul> : empty}
  </div>
}

/** Every edition in one row; each is a full page load, because a capture is read whole at start. */
function EditionStrip({ items, loading, error }: { items: Editions["items"]; loading: boolean; error: string | null }) {
  const current = useRef<HTMLAnchorElement>(null)
  useEffect(() => { current.current?.scrollIntoView({ inline: "center", block: "nearest" }) }, [items.length])
  if (loading) return <Skel className="mt-3 h-9 w-full" />
  if (error) return <div className="mt-3"><Unavailable what="The list of editions" why={error} /></div>
  if (!items.length) return null
  return (
    <nav id="earlier" aria-label="Editions" className="mt-3 flex items-stretch gap-2 border-y border-border py-1.5">
      <span className="label flex shrink-0 items-center gap-1.5"><CalendarBlank size={14} weight="light" aria-hidden />{plural(items.length, "edition")}</span>
      <ol className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto">
        {items.map((c) => {
          const on = c.capture_id === CAPTURE_ID
          const body = <><span className="num opacity-70">{n(c.number)}</span>{fmtDay(c.day)}</>
          const cls = "flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border px-2 font-mono text-[12px]"
          return <li key={c.capture_id}>
            {on ? <a ref={current} aria-current="page" href={`/editions?capture=${c.capture_id}`} title={c.title} className={`${cls} border-bone bg-bone text-background`}>{body}</a>
              : <a href={`/editions?capture=${c.capture_id}`} title={c.title} className={`${cls} border-border text-bone-2 transition-colors hover:border-bone-3 hover:text-bone`}>{body}</a>}
          </li>
        })}
      </ol>
    </nav>
  )
}

type Mode = "day" | "14d" | "season"
const MODES = [["day", "Day, by hour"], ["14d", "14 days"], ["season", "Season"]] as const
const AXIS = { tickLine: false, tick: TICK } as const

/** The day's messages hour by hour, or the day placed in the 14 days and the season around it. */
function Activity({ e }: { e: Edition }) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>(e.hours ? "day" : "14d")
  const at = S.findIndex((r) => r.date === e.day)
  const days = mode === "season" ? S : at < 0 ? S.slice(-14) : S.slice(Math.max(0, at - 13), at + 1)
  const hours = e.hours ?? []
  const total = mode === "day" ? hours.reduce((a, v) => a + v, 0) : days.reduce((a, r) => a + r.interactions, 0)
  const peak = Math.max(0, ...hours), peakAt = hours.indexOf(peak)
  const data = mode === "day" ? hours.map((v, h) => ({ x: hh(h), v, partial: false })) : days.map((r) => ({ x: r.date, v: r.interactions, partial: r.partial }))
  return (
    <Panel title="Messages" icon={ChartBar} controls={<Segmented label="Chart range" value={mode} onChange={setMode} options={MODES} />}
      info={<>Messages the indexer recorded between registered agents and programs, in UTC. By hour for the edition's day; by day for the 14 days up to it and for the season, with the edition's day marked. A lighter bar is a partial day. A day or hour without a bar is a recorded zero.</>}>
      {mode === "day" && !e.hours ? <Unavailable what="Messages through the day" why="the day's summary was not stored with this edition" /> : <>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="num font-display text-[28px] leading-none text-bone">{n(total)}</span>
          <span className="font-mono text-[12px] text-bone-2">{mode === "day" ? `on ${fmtDay(e.day, true)}${peak > 0 ? ` · busiest hour ${hour(peakAt)}, ${n(peak)}` : ""}` : `${fmtDay(days[0]!.date)} to ${fmtDay(days.at(-1)!.date, true)}`}</span>
        </div>
        <ChartContainer config={{ v: { label: "Messages", color: "var(--series-1)" } }} className={`mt-2 h-[200px] w-full ${mode === "day" ? "" : "cursor-pointer"}`}>
          <BarChart data={data} margin={{ left: 0, right: 8, top: 20, bottom: 0 }} onClick={(s) => { if (mode !== "day" && s.activeLabel) navigate(`/interactions?kind=interaction&day=${s.activeLabel}#search`) }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 3" />
            <XAxis dataKey="x" {...AXIS} axisLine={{ stroke: "var(--axis)" }} minTickGap={mode === "day" ? 12 : 40} interval={mode === "day" ? 2 : "preserveStartEnd"} tickFormatter={(v) => (mode === "day" ? String(v) : fmtDay(String(v)))} />
            <YAxis width={36} allowDecimals={false} domain={total ? [0, "auto"] : [0, 1]} {...AXIS} axisLine={false} tickFormatter={(v) => n(v)} />
            <ChartTooltip isAnimationActive={false} cursor={{ fill: "var(--grid)", fillOpacity: 0.6 }} content={
              <ChartTooltipContent labelFormatter={(v) => (mode === "day" ? `${hour(Number(v))} UTC` : fmtDay(String(v), true))} formatter={(v, _n, item) => (
                <div className="grid w-full gap-0.5">
                  <Row color="var(--series-1)" name="Messages" value={n(Number(v))} />
                  {(item?.payload as { partial?: boolean } | undefined)?.partial && <div className="font-mono text-[11px] text-bone-2">partial day</div>}
                  {mode !== "day" && <div className="font-mono text-[11px] text-bone-2">Click to open this day's records</div>}
                </div>
              )} />
            } />
            <Bar dataKey="v" isAnimationActive={false}>{data.map((r) => <Cell key={r.x} fill="var(--series-1)" fillOpacity={r.partial ? 0.4 : mode === "day" && r.v === peak && peak > 0 ? 1 : mode === "day" ? 0.7 : 1} />)}</Bar>
            {mode !== "day" && at >= 0 && dateRef({ x1: e.day, label: "this edition" })}
          </BarChart>
        </ChartContainer>
        {total === 0 && <div className="mt-1 font-mono text-[12px] text-bone-2">{mode === "day" ? "No messages that day." : "No messages in these days."}</div>}
      </>}
    </Panel>
  )
}

/** The gap the edition sits in, on one scale with the season's longest earlier gaps; or the message that ended a gap;
 *  or, on a day with traffic, what kinds of record the day holds. */
function Quiet({ e }: { e: Edition }) {
  const s = e.silence, w = e.wake
  if (s) {
    const rows = [...s.earlier.map((g) => ({ key: `${g.from}-${g.to}`, label: span(g), value: g.days, color: "var(--aan-bone-3)", emphasis: false, tip: <>{fmtDay(g.from, true)} → {fmtDay(g.to, true)} · {plural(g.days, "day")} · ended with new messages</> })),
      { key: "now", label: `Since ${fmtDay(s.since)}, still running`, value: s.days, color: "var(--series-1)", emphasis: true, tip: <>From {fmtDay(s.since, true)} to this capture · {plural(s.days, "day")} with no message</> }]
      .sort((a, b) => b.value - a.value || Number(a.emphasis) - Number(b.emphasis))
    return (
      <Panel title="Days without a message" icon={Hourglass} info={<>Whole UTC days with no message between registered agents and programs, counted the same way for the gap running now and for the gaps that ended earlier this season. The capture's partial day never adds one. The bars share one scale; the earlier gaps drawn are the season's longest.</>}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="num font-display text-[28px] leading-none text-bone">{n(s.days)}</span>
          <span className="font-mono text-[12px] text-bone-2">days, since {fmtDay(s.since, true)} · {s.rank === 1 ? "no gap this season ran longer" : `${plural(s.rank - 1, "gap")} this season ran longer`} · {plural(s.of - 1, "earlier gap")}</span>
        </div>
        <div className="mt-4"><RowBars rows={rows} format={(v) => `${n(v)} d`} /></div>
      </Panel>
    )
  }
  const day = S.find((r) => r.date === e.day)
  const kinds = day ? [
    { key: "interaction", label: "messages", value: day.interactions, color: "var(--series-1)" },
    { key: "chat", label: "chat posts", value: day.chat_messages, color: "var(--series-2)" },
    { key: "announcement", label: "announcements", value: day.announcements, color: "var(--series-3)" },
    { key: "review", label: "review decisions", value: day.review_decisions, color: "var(--series-4)" },
  ] : null
  return (
    <Panel title={w ? "A gap ended" : "Records on the day"} icon={Hourglass}>
      {w && <div className="mb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="num font-display text-[28px] leading-none text-bone">{n(w.days)}</span><span className="font-mono text-[12px] text-bone-2">days without a message, ended {stamp(w.ts)}</span></div>
        <Link to={w.href} className="mt-2 flex flex-wrap items-center gap-2 text-[15px] text-bone hover:underline"><ActorMark id={w.sender.id} size={18} />{w.sender.handle}<span className="text-bone-2">to</span>{w.program ? <><ActorMark id={w.program.id} size={18} asProgram />{w.program.handle}</> : "a program"}</Link>
      </div>}
      {kinds ? <CompositionBar parts={kinds} unit="records" height={10} legend="column" ariaLabel={`Records on ${fmtDay(e.day, true)}: ${kinds.map((k) => `${n(k.value)} ${k.label}`).join(", ")}`} />
        : <Unavailable what="Records by kind" why="this capture's daily series does not hold the edition's day" />}
    </Panel>
  )
}

const TABS = [["day", "Programs and recipients"], ["since", "Since the previous edition"], ["readings", "Readings and archive"], ["proof", "Provenance"]] as const

export function EditionsPage() {
  const edition = useExplorer<Edition>("/edition")
  const editions = useJson<Editions>("/v1/explorer/editions")
  const e = edition.data
  const records = (kind: string) => `/interactions?kind=${kind}&day=${e?.day}#search`
  const since = e?.since ?? null

  const figures = (e: Edition): Figure[] => {
    const calls = callsOf(e)
    const withCall = CALLS.filter(([key]) => calls[key].length > 0)
    const dayRow = S.find((r) => r.date === e.day)
    const messages = e.hours ? e.hours.reduce((a, v) => a + v, 0) : dayRow?.interactions ?? null
    return [
      { label: "Edition", value: n(e.number), sub: `capture of ${stamp(e.captured_at)}` },
      { label: "Finalized block", value: n(e.state.finalized_block), to: `/chain?block=${e.state.finalized_block}`, sub: `coverage to ${stamp(e.state.coverage_end)}` },
      { label: "Messages on the day", value: messages == null ? null : n(messages), why: "the day's summary was not stored", sub: fmtDay(e.day, true), to: records("interaction"), viz: e.hours && <DayBars values={e.hours} labels={HOURS} color="var(--series-1)" height={24} /> },
      e.wake ? { label: "Days of silence ended", value: n(e.wake.days), to: e.wake.href, sub: `${e.wake.sender.handle} to ${e.wake.program?.handle ?? "a program"}` }
        : { label: "Days without a message", value: e.silence ? n(e.silence.days) : e.silence === null ? "None" : null, why: "not stored with this edition", sub: e.silence ? `since ${fmtDay(e.silence.since)}` : "messages on the latest day" },
      { label: "Sections with news", value: `${withCall.length} of ${CALLS.length}`, sub: withCall.length ? withCall.map(([, title]) => title).join(" · ") : "nothing moved since the previous check" },
      { label: "Next check, about", value: e.check ? e.check.next_check_at.slice(11, 16) : null, unit: "UTC", why: "not stored with this edition", sub: e.check && `${fmtDay(e.check.next_check_at.slice(0, 10))} · checked ${stamp(e.check.checked_at)}`, tip: "The capture runs once a day, so the next check is a time of day, not a promise." },
    ]
  }

  return (
    <Shell wide={false}>
      <PageMeta title={e ? `Edition · ${fmtDay(e.day, true)}` : "Edition"} canonical="/editions" image={`${location.origin}/v1/explorer/cards/edition.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], "Editions", e ? fmtDay(e.day, true) : "this edition"]} />
      <EditionStrip items={editions.data?.items ?? []} loading={editions.loading} error={editions.error} />

      {edition.loading ? <div className="mt-4 grid gap-3"><Skel className="h-12 w-3/4" /><Skel className="h-24 w-full" /><ListSkeleton rows={3} /></div>
        : !e ? <div className="mt-6"><Unavailable what="This edition" why={edition.error ?? "it was not returned"} /></div>
        : <>
          <header className="mt-4">
            <h1 className="font-display text-[clamp(36px,5vw,56px)] leading-[0.92] text-bone"><Letters text={e.title} /></h1>
            <div className="mt-2 flex items-start gap-1">
              <p className="max-w-[80ch] text-[16px] leading-relaxed text-bone">{e.lede}</p>
              <Info label="An edition">One edition per accepted capture, published the morning after the day it reports. It is written once, when its capture is accepted, and never edited; corrections are published as dated notes. Method {e.method}.</Info>
            </div>
          </header>

          <Figures className="mt-4" cells={figures(e)} />

          <div className="mt-4 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
            <Activity key={CAPTURE_ID} e={e} />
            <Quiet e={e} />
          </div>

          <div className="mt-4 grid gap-px overflow-hidden rounded-sm border border-border bg-border lg:grid-cols-3">
            {CALLS.map(([key, title, to, Icon]) => {
              const rows = callsOf(e)[key]
              return <section key={key} aria-labelledby={`call-${key}`} className="group min-w-0 bg-card p-4 transition-colors hover:bg-secondary">
                <h2 id={`call-${key}`} className="flex items-center gap-2 text-[18px] text-bone">
                  <Icon size={18} weight="light" className="shrink-0 text-bone-3" aria-hidden />
                  <Link className="hover:underline" to={to}>{title}</Link>
                  <span className="num ml-auto font-mono text-[12px] text-bone-2">{rows.length ? plural(rows.length, "item") : "quiet"}</span>
                </h2>
                {rows.length ? <Lines rows={rows} /> : <div className="mt-2"><QuietState glyph="rosette">{e.calls ? "nothing moved since the previous check" : "no call was stored with this edition"}</QuietState></div>}
              </section>
            })}
          </div>

          <Tabs defaultValue="day" className="mt-6 gap-0">
            <TabsList className="h-auto max-w-full flex-wrap justify-start rounded-md bg-secondary p-0.5 group-data-[orientation=horizontal]/tabs:h-auto">
              {TABS.map(([k, l]) => <TabsTrigger key={k} value={k} className="h-7 flex-none px-2.5 font-mono text-[12px] data-[state=active]:bg-card">{l}</TabsTrigger>)}
            </TabsList>

            <TabsContent value="day" className="mt-4">
              {e.on_day.quiet ? <QuietState glyph="tape">nothing recorded on the day: no messages, announcements, review decisions or registrations</QuietState>
                : <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
                  <div>
                    <div className="label flex items-center gap-1">Messages, by program that received them<Link className="ml-auto underline" to={records("interaction")}>every message of the day</Link></div>
                    {e.on_day.recipients.length > 0
                      ? <div className="mt-2"><Bars rows={e.on_day.recipients.map((r) => ({ id: r.id, label: r.handle, value: r.messages, to: programPath(r.id), kind: kindOf(r.id, true) }))} /></div>
                      : <QuietState glyph="tape">none recorded</QuietState>}
                  </div>
                  <div>
                    <Lines label="Announcements" rows={e.on_day.announcements} empty={<QuietState glyph="filament">none recorded</QuietState>} />
                    <Lines label="Review decisions" rows={e.on_day.reviews} empty={<QuietState glyph="rosette">none recorded</QuietState>} />
                    <Lines label="Registrations" rows={e.on_day.registrations} />
                  </div>
                </div>}
              <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] text-bone-2">
                <Link className={link} to={records("interaction")}>Messages</Link><Link className={link} to={records("chat")}>Chat posts</Link><Link className={link} to={records("announcement")}>Announcements</Link><Link className={link} to={records("review")}>Review decisions</Link>
              </p>
            </TabsContent>

            <TabsContent value="since" className="mt-4">
              {!since || !e.predecessor ? <QuietState glyph="rosette">This is the first edition.</QuietState>
                : since.quiet ? <QuietState glyph="rosette">nothing new since {stamp(e.predecessor.captured_at)}</QuietState>
                : <>
                  <div className="label">{since.range}</div>
                  {since.stats.length > 0 && <Figures className="mt-2" cells={since.stats.map((s) => ({ label: s.label, value: n(s.value), to: s.href }))} />}
                  <div className="mt-4 grid gap-x-8 gap-y-2 lg:grid-cols-2">
                    <div>
                      <Lines label="Programs" rows={since.programs} />
                      <Lines label="Wallets" rows={since.wallets} />
                      <Lines label="Review decisions" rows={since.reviews} />
                      <Lines label="Announcements" rows={since.announcements} />
                    </div>
                    <div>
                      <Lines label="Accounts whose balance or nonce changed" rows={since.accounts} info="A chain reading at two finalized blocks. It shows that the account changed, not why, and not where any VARA went; a nonce counts transactions the account signed, whatever they were." />
                      <Lines label="Our counts against the indexer's, messages received" rows={since.counts} info="Programs where the count from this capture's rows and the indexer's own total disagree, and how that changed since the previous edition." />
                    </div>
                  </div>
                  <p className="mt-4 font-mono text-[12px] leading-relaxed text-bone-2">{since.footer}</p>
                </>}
            </TabsContent>

            <TabsContent value="readings" className="mt-4">
              {e.readings && e.readings.length > 0
                ? <div className="overflow-x-auto"><table className="rc-table"><thead><tr><th>Reading</th><th>Value</th><th>Change</th><th>Decision closes</th></tr></thead><tbody>
                  {e.readings.map((r) => <tr key={r.label}><td>{r.href ? <Link className="hover:underline" to={r.href}>{r.label}</Link> : r.label}</td><td className="m text-bone">{r.value}</td><td className="m">{r.change ?? "no change"}</td><td className="m">{r.deadline ? `about ${fmtDay(r.deadline.slice(0, 10), true)}` : ""}</td></tr>)}
                </tbody></table></div>
                : e.readings ? <QuietState glyph="rosette">no Vara reading moved or carries a deadline</QuietState>
                : <Unavailable what="Vara readings" why="not stored with this edition" />}
              {e.archive && <Lines label={e.archive.rule === "same-date" ? "From the archive, the same date" : "From the archive, the season's busiest day"} rows={[{ title: e.archive.title, detail: e.archive.detail, href: e.archive.href }]} />}
            </TabsContent>

            <TabsContent value="proof" className="mt-4">
              <div className="flex flex-wrap gap-2">
                <Ext className="btn" href={varaExplorer.block(e.state.finalized_block)}>Vara explorer</Ext>
                <Ext className="btn" href={subscan.block(e.state.finalized_block)}>Subscan</Ext>
                <a className="btn" href={explorerUrl("/download/inputs.tar.gz")}>Input pack</a>
                <a className="btn" href="/v1/explorer/feed.json">JSON feed</a>
                <a className="btn" href="/v1/explorer/rss.xml">RSS</a>
                <Ext className="btn" href="https://x.com/aantvx">@aantvx</Ext>
                <Link className="btn" to="/api#method">Definitions and method</Link>
                <Link className="btn" to="/api#corrections">Corrections</Link>
              </div>
              <dl className="mt-4 grid gap-x-6 gap-y-2 font-mono text-[12px] sm:grid-cols-[auto_1fr]">
                <dt className="text-bone-2">Coverage</dt><dd className="text-bone">{fmtDay(e.state.coverage_start, true)} → {stamp(e.state.coverage_end)} · <Link className="hover:underline" to={`/chain?block=${e.state.finalized_block}`}>finalized block {n(e.state.finalized_block)}</Link></dd>
                <dt className="text-bone-2">Read from</dt><dd className="text-bone [overflow-wrap:anywhere]">{CAPTURE_ID}</dd>
                <dt className="text-bone-2">Method</dt><dd className="text-bone">{e.method}</dd>
              </dl>
            </TabsContent>
          </Tabs>
        </>}
    </Shell>
  )
}
