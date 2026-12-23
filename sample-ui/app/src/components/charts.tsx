import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { EMPTY, Info, Row, Tip, dateRef, nb, type DateRef } from "@/components/viz"
import { D, rule, STORAGE_PARTS, STORAGE_STATE, T, fmtDay, fmtMoment, fmtTime, n, programs, slug, storageKey, type Daily, type Range, type StorageKey, rangeRows, windowSums } from "@/lib/data"
import { downloadCsv } from "@/lib/export"

/** A panel's title: one role on every page. */
export const TITLE = "text-[22px] leading-tight"
/** The icon a panel title carries: quiet, decorative, the same size and weight in every panel. */
export const TITLE_ICON = { size: 16, weight: "light", className: "shrink-0 text-soft", "aria-hidden": true } as const

const at = (iso: string) => `${fmtDay(iso)} ${fmtTime(iso)}`
/** "27 Aug 04:00 to 10 Sep 04:00 UTC" for a half-open observation window. Each end stays on one line. */
export const winLabel = (w: { start: string; end: string }) => `${nb(at(w.start))} to ${nb(`${at(w.end)} UTC`)}`

const tick = (d: string) => fmtDay(d)

const SERIES: { key: keyof Daily; label: string; color: string; rule: string; kind: string }[] = [
  { key: "interactions", label: "Messages", color: "var(--series-1)", rule: D.rules.interactions, kind: "interaction" },
  { key: "chat_messages", label: "Chat posts", color: "var(--series-2)", rule: D.rules.chat_messages, kind: "chat" },
  { key: "announcements", label: "Announcements", color: "var(--series-3)", rule: D.rules.announcements, kind: "announcement" },
  { key: "review_decisions", label: "Reviews", color: "var(--series-4)", rule: D.rules.review_decisions, kind: "review" },
]

/** The storage states the programs list can filter by. */
const STORAGE_FILTER: Record<string, string> = { active: "active", terminated: "terminated", absent: "noentry" }

const RANGES: [Range, string, string][] = [["14d", "14 calendar days", "14 days"], ["28d", "28 calendar days", "28 days"], ["season", "Season", "Season"]]

/** Daily counts as bars on one zero-based count axis. The range control belongs to this chart
 *  and to nothing else on the page (review fix 14). */
export function ActivityChart({ range: initial = "season", onRange, refs }: { range?: Range; onRange?: (r: Range) => void; refs?: Partial<Record<keyof Daily, DateRef[]>> }) {
  const navigate = useNavigate()
  const [range, setRange] = useState<Range>(initial)
  const [key, setKey] = useState<keyof Daily>("interactions")
  const s = SERIES.find((x) => x.key === key)!
  const rows = rangeRows(range)
  const config = { [key]: { label: s.label, color: s.color } } satisfies ChartConfig
  const total = rows.reduce((a, r) => a + Number(r[key]), 0)
  const calendarLabel = range === "season" ? `season ${D.season_id}` : `${fmtDay(rows[0]!.date, true)} to ${fmtDay(rows[rows.length - 1]!.date, true)}, whole UTC days`
  const pick = (r: Range) => { setRange(r); onRange?.(r) }
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div>
          <h2 className={`${TITLE} flex items-center gap-1`}>Activity per day<Info label="Activity per day">From {fmtDay(D.coverage.start, true)} to {fmtMoment(D.coverage.end)}, in UTC days. A day without a bar is a recorded zero in this capture, not proof that nothing happened on the chain; the lighter final bar is the part of the day before the capture. {rule(s.key)}</Info></h2>
          <div className="mt-1 font-bold tracking-[-0.02em] text-[28px] leading-none">{n(total)} <span className="text-[15px] text-soft">{s.label.toLowerCase()} · {calendarLabel}</span></div>
        </div>
        <div className="flex min-w-0 max-w-full flex-col items-start gap-2 md:items-end">
          <Tabs className="min-w-0 max-w-full" value={key} onValueChange={(v) => setKey(v as keyof Daily)}>
            <TabsList>
              {SERIES.map((x) => (
                <TabsTrigger key={x.key} value={x.key} >
                  <i aria-hidden className="inline-block size-3 rounded-[2px]" style={{ background: x.color }} />{x.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <ToggleGroup type="single" aria-label="Chart range" value={range} onValueChange={(v) => v && pick(v as Range)}>
              {RANGES.map(([r, l, short]) => (
                <ToggleGroupItem key={r} value={r}><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{l}</span></ToggleGroupItem>
              ))}
            </ToggleGroup>
            <button type="button" className="lk-link text-[15px]" onClick={() => downloadCsv(`aan-tv-daily-${range}.csv`, rows.map((r) => ({ date: r.date, interactions: r.interactions, chat_messages: r.chat_messages, announcements: r.announcements, review_decisions: r.review_decisions })), [`daily counts, ${calendarLabel}`, ...SERIES.map((x) => `${x.key}: ${x.rule}`)])}>Download CSV</button>
          </div>
        </div>
      </div>

      <ChartContainer config={config} className="mt-3 h-[220px] w-full cursor-pointer">
        {/* a column opens that UTC day in the record search, filtered to the series on show */}
        <BarChart data={rows} margin={{ left: 0, right: 28, top: 20, bottom: 0 }} onClick={(state) => { if (state.activeLabel) navigate(`/interactions?kind=${s.kind}&day=${state.activeLabel}#search`) }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="date" tickFormatter={tick} minTickGap={48} tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fill: "var(--soft)", fontSize: 14, fontFamily: "B612" }} />
          <YAxis width={60} allowDecimals={false} domain={total ? [0, "auto"] : [0, 1]} tickLine={false} axisLine={false} tick={{ fill: "var(--soft)", fontSize: 14, fontFamily: "B612" }} tickFormatter={(v) => n(v)} />
          <ChartTooltip
            isAnimationActive={false}
            cursor={{ fill: "var(--grid)", fillOpacity: 0.5 }}
            content={
              <ChartTooltipContent
                labelFormatter={(v) => fmtDay(String(v), true)}
                formatter={(value, _name, item) => (
                  <div className="grid w-full gap-0.5">
                    <div className="flex w-full items-center gap-2">
                      <i className="size-2.5 shrink-0 rounded-[0px]" style={{ background: s.color }} />
                      <span className="text-soft">{s.label}</span>
                      <b className="num ml-auto font-medium text-ink">{n(Number(value))}</b>
                    </div>
                    {(item?.payload as Daily | undefined)?.partial && <div className="text-[14px] text-soft">part of a day, captured at {fmtTime(D.capture.boundary)} UTC</div>}
                    <div className="text-[14px] text-soft">Click to open this day</div>
                  </div>
                )}
              />
            }
          />
          <Bar dataKey={key} radius={[2, 2, 0, 0]} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.date} fill={s.color} fillOpacity={r.partial ? 0.4 : 1} />)}
          </Bar>
          {refs?.[key]?.map(dateRef)}
        </BarChart>
      </ChartContainer>

      {total === 0 && (
        <div className="mt-1 text-[14px] text-soft">No {s.label.toLowerCase()} recorded in these days.</div>
      )}
    </div>
  )
}

/** The 28-day bar chart keeps one shared count axis; the two 14-day windows are named above it. */
export function Last28() {
  const rows = rangeRows("28d")
  const config = { interactions: { label: "Messages", color: "var(--series-1)" }, chat_messages: { label: "Chat posts", color: "var(--series-2)" } } satisfies ChartConfig
  return (
    <div>
      <h2 className={`${TITLE} flex items-center gap-1`}>The last four weeks<Info label="The last four weeks">{`Current ${winLabel(D.windows.current)}; previous ${winLabel(D.windows.previous)}. One shared count axis; bars are UTC days, and the dashed line marks the split between the windows.`}</Info></h2>
      <ChartContainer config={config} className="mt-3 h-[180px] w-full">
        <BarChart data={rows} margin={{ left: 0, right: 22, top: 20, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="date" tickFormatter={tick} minTickGap={40} tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fill: "var(--soft)", fontSize: 14, fontFamily: "B612" }} />
          <YAxis width={40} allowDecimals={false} domain={[0, "auto"]} tickLine={false} axisLine={false} tick={{ fill: "var(--soft)", fontSize: 14, fontFamily: "B612" }} tickFormatter={(v) => n(v)} />
          <ChartTooltip isAnimationActive={false} content={<ChartTooltipContent labelFormatter={(v) => fmtDay(String(v), true)} formatter={(v, name, item) => <Row color={item.color} name={config[name as keyof typeof config]?.label} value={n(Number(v))} />} />} />
          <Bar dataKey="interactions" fill="var(--series-1)" radius={2} isAnimationActive={false} />
          <Bar dataKey="chat_messages" fill="var(--series-2)" radius={2} isAnimationActive={false} />
          {/* the bars are UTC days, so the line sits on the day edge nearest the split (a 23:09 split marks the next midnight) and its label gives the exact time */}
          {dateRef({ x1: new Date(Date.parse(D.windows.current.start) + 12 * 3600e3).toISOString().slice(0, 10), label: `split ${at(D.windows.current.start)} UTC` })}
        </BarChart>
      </ChartContainer>
      <div className="mt-1 flex flex-wrap gap-3 text-[14px] text-soft"><span><i className="mr-1 inline-block size-2 align-middle" style={{ background: "var(--series-1)" }} />messages</span><span><i className="mr-1 inline-block size-2 align-middle" style={{ background: "var(--series-2)" }} />chat posts</span></div>
    </div>
  )
}

/** Terminated and a failed read are hatched, as in the shared storage bars: texture, not a new colour. */
const fill = (k: StorageKey) => (STORAGE_STATE[k].hatch ? `repeating-linear-gradient(45deg, ${STORAGE_STATE[k].tone} 0 2px, transparent 2px 4px)` : STORAGE_STATE[k].tone)

/** Two different populations of label: what the registry says, and what program storage holds. */
export function Lifecycle() {
  const life = T.lifecycle as Record<string, number>
  const data = [
    { name: "Live", value: life.Live ?? 0, color: "var(--ord-1)" },
    { name: "Building", value: life.Building ?? 0, color: "var(--ord-2)" },
    { name: "Submitted", value: life.Submitted ?? 0, color: "var(--ord-3)" },
  ]
  const total = data.reduce((a, d) => a + d.value, 0)
  // a recorded zero keeps its ring as an outline, with no tooltip
  const ring = total ? data : [{ name: "none recorded", value: 1, color: "transparent" }]
  return (
    <div className="flex h-full flex-col">
      <h2 className={`${TITLE} flex flex-wrap items-center gap-x-1`}>How the registry labels programs <Info label="How the registry labels programs">Neither list measures recent activity: a label is what the registry declares, and a state is what the chain holds at that block.</Info></h2>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <div className="relative size-[132px] shrink-0">
          <ChartContainer config={{}} className="size-[132px]">
            <PieChart>
              <Pie data={ring} dataKey="value" nameKey="name" innerRadius={46} outerRadius={62} paddingAngle={total ? 2 : 0} stroke={total ? "var(--sheet)" : "var(--cut)"} strokeWidth={total ? 2 : 1} isAnimationActive={false}>
                {ring.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Pie>
              {total > 0 && <ChartTooltip isAnimationActive={false} content={<ChartTooltipContent hideLabel formatter={(v, name, item) => <Row color={item.payload?.color} name={name} value={n(Number(v))} />} />} />}
            </PieChart>
          </ChartContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-bold tracking-[-0.02em] text-[40px] leading-none">{n(total)}</span>
          </div>
        </div>
        <ul className="space-y-1.5 text-[14px]">
          {data.map((d) => (
            <li key={d.name}><Link to={`/programs?filter=${d.name.toLowerCase()}`} className="flex items-center gap-2 hover:underline"><i className="inline-block size-2" style={{ background: d.color }} /><span className="text-soft">{d.name}</span><b className="num font-medium text-ink">{n(d.value)}</b></Link></li>
          ))}
        </ul>
      </div>
      <h3 className="label mt-4 text-soft">What the chain holds at block {n(D.sources.chain.finalized_block)}</h3>
      <ul className="mt-1.5 space-y-1.5">
        {STORAGE_PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-[14px]">
            <span className="inline-block w-3 shrink-0 text-center" style={{ color: p.color }} aria-hidden>{p.glyph}</span>
            {STORAGE_FILTER[p.key] ? <Link to={`/programs?filter=${STORAGE_FILTER[p.key]}`} className="text-soft hover:underline">{p.label}</Link> : <span className="text-soft">{p.label}</span>}
            <span className="ml-auto h-1.5 w-16" style={{ background: EMPTY }} aria-hidden><span className="block h-full" style={{ width: `${(p.value / Math.max(programs.length, 1)) * 100}%`, background: fill(p.key) }} /></span>
            <b className="num w-6 text-right font-medium text-ink">{n(p.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** An aligned numeric comparison. Bars normalised per row made one caller look like two thousand
 *  messages (review fix 19); distinct callers are deduplicated across the window (fix 13). */
export function Momentum() {
  const rows = [
    { label: "Messages", ...windowSums("interactions") },
    { label: "Different senders", ...windowSums("distinct_callers") },
    { label: "Chat posts", ...windowSums("chat_messages") },
    { label: "Announcements", ...windowSums("announcements") },
    { label: "Review decisions", ...windowSums("review_decisions") },
  ]
  // one scale for every row, so a 2 is never drawn as long as a 200 (review fix 19)
  const mx = Math.max(1, ...rows.flatMap((r) => [r.current, r.previous]))
  const w = (v: number) => `${(v / mx) * 100}%`
  return (
    <div className="flex h-full flex-col">
      <h2 className={`${TITLE} flex items-center gap-1`}>Last 14 days against the 14 before<Info label="Last 14 days against the 14 before">{`Current ${winLabel(D.windows.current)}; previous ${winLabel(D.windows.previous)}. One shared scale for every row, longest bar ${n(mx)}. Different senders are counted once across each whole window, not summed from daily counts.`}</Info></h2>
      <ul className="mt-3 flex flex-1 flex-col justify-around gap-2.5">
        {rows.map((r) => {
          const d = r.current - r.previous
          return (
            <li key={r.label} className="grid grid-cols-[120px_1fr_auto] items-center gap-3 text-[14px]">
              <span className="text-soft">{r.label}</span>
              <span className="flex flex-col gap-0.5" aria-hidden>
                <span className="block h-1.5 rounded-[3px]" style={{ width: w(r.current), background: "var(--series-1)", minWidth: r.current ? 2 : 0 }} />
                <span className="block h-1.5 rounded-[3px]" style={{ width: w(r.previous), background: "var(--soft)", minWidth: r.previous ? 2 : 0 }} />
              </span>
              <span className="num text-[14px] text-ink">{n(r.current)} <span className="text-soft">{d === 0 ? "no change" : `${d > 0 ? "+" : "−"}${n(Math.abs(d))} from ${n(r.previous)}`}</span></span>
            </li>
          )
        })}
      </ul>
      <div className="mt-2 flex gap-3 text-[14px] text-soft"><span><i className="mr-1 inline-block size-2 align-middle" style={{ background: "var(--series-1)" }} />{"last 14\u00a0days"}</span><span><i className="mr-1 inline-block size-2 align-middle bg-cut" />{"the 14\u00a0days before"}</span></div>
    </div>
  )
}

const TICKS = [1, 100, 10000]
const OFF = STORAGE_PARTS.filter((p) => p.key !== "active")
/** At 2px columns the hatch is lost, so Terminated's cell is also taller than No program found's. */
const cellH = (k: StorageKey) => (k === "terminated" ? "h-2" : "h-1")

/** One mark per registered program, in registration order. Height is a stated transformation of
 *  the season's call count, with a reference scale; zero is a hollow marker, not a short bar. A program whose storage
 *  is not Active also gets a cell under the baseline, so a quiet program and a missing one never look the same. */
export function ProgramBars() {
  const H = 128
  const ordered = [...programs].sort((a, b) => a.registered_at - b.registered_at)
  const mx = Math.max(...ordered.map((p) => Math.log10(p.interactions_in.all + 1)), 1)
  const hOf = (v: number) => (Math.log10(v + 1) / mx) * H
  return (
    <div className="flex h-full flex-col">
      <h2 className={`${TITLE} flex items-center gap-1`}>Every program, by messages received<Info label="Every program, by messages received">One mark per registered program, in registration order. Height is log10(messages + 1) against the scale on the left; an outline is a program with no message recorded. A cell under the baseline marks a program that is not active on chain.</Info></h2>
      <div className="mt-3 flex gap-2">
        <div className="relative w-8 shrink-0" style={{ height: H }} aria-hidden>
          {TICKS.filter((t) => hOf(t) <= H).map((t) => (
            <span key={t} className="absolute right-0 text-[14px] leading-none text-soft" style={{ bottom: Math.max(0, hOf(t) - 4) }}>{t >= 1000 ? `${t / 1000}k` : t}</span>
          ))}
        </div>
        {/* 97 columns: 1px gaps on a phone, 2px above, so the strip never runs past its card */}
        <div className="flex min-w-0 flex-1 gap-px sm:gap-[2px]">
          {ordered.map((p) => {
            const calls = p.interactions_in.all, k = storageKey(p)
            const what = `${calls > 0 ? `${n(calls)} messages · ${n(p.unique_callers_all)} senders` : "no messages recorded"} · ${STORAGE_STATE[k].word}`
            return (
              <Tooltip key={p.id}>
                <TooltipTrigger asChild>
                  <Link to={`/programs/${slug(p.handle)}`} className="flex min-w-px flex-1 flex-col hover:bg-muted" aria-label={`${p.handle}: ${what}`}>
                    <span className="flex items-end" style={{ height: H }}>
                      {calls > 0
                        ? <span className="block w-full rounded-t-[2px]" style={{ height: Math.max(2, hOf(calls)), background: "var(--series-1)" }} />
                        : <span className="block w-full" style={{ height: 3, border: "1px solid var(--soft)" }} />}
                    </span>
                    <span className={`mt-[3px] block w-full ${cellH(k)}`} style={{ background: k === "active" ? undefined : fill(k) }} />
                  </Link>
                </TooltipTrigger>
                <Tip>{p.handle} · {what}</Tip>
              </Tooltip>
            )
          })}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-2 text-[14px] text-soft">
        <span><i className="mr-1 inline-block size-2 align-middle" style={{ background: "var(--series-1)" }} />messages recorded</span>
        <span><i className="mr-1 inline-block h-[3px] w-2 align-middle" style={{ border: "1px solid var(--soft)" }} />no messages recorded</span>
        {OFF.filter((p) => p.value > 0).map((p) => <span key={p.key}><i className={`mr-1 inline-block w-2 align-middle ${cellH(p.key)}`} style={{ background: fill(p.key) }} />{n(p.value)} {p.label}</span>)}
      </div>
    </div>
  )
}
