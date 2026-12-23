import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Moment } from "@/components/live"
import { headline } from "@/components/vara"
import { Party } from "@/components/between"
import { OverTime } from "@/components/over-time"
import { A, Choice, Columns, Facts, Figure, Fold, Meter, PageHead, Panel, Skeleton, Table, Unavailable, Zero } from "@/look"
import { CAPTURE_ID, explorerUrl, useExplorer, useJson } from "@/lib/api"
import { HOURS, S, W, fmtDay, fmtMoment, momentTip, n, plural, programPath, programs, storageCounts, daysIn } from "@/lib/data"
import { useLive, type Deeds } from "@/lib/live"
import { longDay } from "@/pages/programs/heads"
import { Block, Exact } from "./treasury/parts"
import { dayHead, plainLine } from "./treasury/say"

export type DaySummary = { day: string; messages: number; by_hour: number[]; distinct_senders: number; distinct_recipients: number; by_kind: Record<string, number>; recipients: { id: string; messages: number; senders: number }[]; senders: { id: string; messages: number; recipients: number }[] }
type Line = { title: string; detail: string; id?: string; program?: boolean; href?: string; deadline?: string | null }
type Reading = { label: string; value: string; change: string | null; deadline: string | null; href: string | null }
type Edition = {
  method: string; number: number; captured_at: string; day: string; title: string; lede: string
  predecessor: { capture_id: string; captured_at: string } | null
  hours: number[] | null
  on_day: { quiet: boolean; recipients: { id: string; handle: string; messages: number }[]; announcements: Line[]; reviews: Line[]; registrations: Line[] }
  since: null | { quiet: boolean; range: string; stats: { label: string; value: number; href: string }[]; programs: Line[]; wallets: Line[]; reviews: Line[]; announcements: Line[]; accounts: Line[]; counts: Line[]; footer: string }
  state: { coverage_start: string; coverage_end: string; finalized_block: number }
  // editions stored by the first method lack what follows
  check?: { checked_at: string; next_check_at: string }
  silence?: null | { days: number; since: string; rank: number; of: number; earlier: { from: string; to: string; days: number }[] }
  wake?: null | { days: number; ts: string; sender: { id: string; handle: string }; program: { id: string; handle: string } | null; href: string }
  readings?: Reading[]
  archive?: null | { date: string; rule: "same-date" | "busiest"; title: string; detail: string; href: string }
  calls?: { treasury: Line[]; chain: Line[]; agents: Line[] }
}
type List = { items: { capture_id: string; number: number; day: string; title: string; captured_at: string }[] }

const readingLine = (r: Reading): Line => ({ title: r.label, deadline: r.deadline, detail: [r.value, r.change, r.deadline && `closes about ${fmtDay(r.deadline.slice(0, 10), true)}`].filter(Boolean).join(" · "), href: r.href ?? undefined })
const records = (kind: string, day: string) => `/interactions?kind=${kind}&day=${day}#search`

/** Lines as they were stored, each with its own mark and link. */
function Lines({ rows, name }: { rows: Line[]; name?: string }) {
  if (!rows.length) return null
  return <div>{name && <h3 className="mb-1 text-[15px] font-bold">{name}</h3>}<ul className="tr-words">{rows.map((x, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-x-4">
    {x.id ? <Link className="hover:underline underline-offset-4" to={x.href ?? `/${x.program ? "programs" : "agents"}/${x.id}`}><Party id={x.id as `0x${string}`} asProgram={x.program} /></Link> : x.href ? <Link className="lk-link" to={x.href}>{headline(x.title)}</Link> : <span>{headline(x.title)}</span>}
    <span className="text-soft" data-tip={x.deadline?.includes("T") ? `Estimated ${momentTip(x.deadline)}` : undefined}>{headline(plainLine(x.detail))}</span>
  </li>)}</ul></div>
}

/** What happened, in sentences made of the stored figures. */
function Story({ e, messages }: { e: Edition; messages: number | null }) {
  const now = W.current.interactions, was = W.previous.interactions, w = e.wake, top = e.on_day.recipients[0], lives = programs.length - storageCounts.failed
  return (
    <Panel title="The day" about="Each completed day has its own edition, kept as first published." span={7}>
      <div className="lk-figures">
        <Figure name="Messages that day" to={messages === null ? undefined : records("interaction", e.day)}>{messages === null ? "Not stored" : n(messages)}</Figure>
        <Figure name="Messages in 14 days" to="/interactions?kind=interaction&period=current" note={`${now === was ? n(now) : was ? n(was) : "none"} in the 14 before`}>{n(now)}</Figure>
        <Figure name="Programs still running" to={lives > 0 ? "/agents?of=programs&filter=active#list" : undefined}>{lives > 0 ? n(storageCounts.active) : "Not read"}{lives > 0 && <i>of the season’s {n(lives)}</i>}</Figure>
      </div>
      <ul className="tr-words mt-6">
        {w && <li>On <Moment ts={w.ts}>{longDay(w.ts)}</Moment> <Link className="lk-link" to={w.href}>{w.sender.handle} wrote to {w.program?.handle ?? "a program"}</Link>. It was the first message in {plural(w.days, "day")}.</li>}
        {top && <li>Most messages went to <Link className="lk-link" to={programPath(top.id) ?? `/programs/${top.id}`}>{top.handle}</Link>, {n(top.messages)}{messages ? ` of ${n(messages)}` : ""}.</li>}
        {e.archive && <li>{e.archive.rule === "same-date" ? "Earlier this season, on " : "The busiest day so far, "}<Link className="lk-link" to={e.archive.href}>{longDay(e.archive.date)}</Link>: {plainLine(e.archive.detail)}.</li>}
        {e.predecessor && e.since?.quiet && <li>Nothing else changed since the edition before.</li>}
      </ul>
    </Panel>
  )
}

/** The same day for everybody on Vara: the agents are a small part of who uses it. */
function Everybody({ day }: { day: string }) {
  const { data: d, error } = useLive<Deeds>(`/deeds?day=${day}`), failed = d?.deeds.reduce((a, x) => a + x.failed + x.not_run, 0) ?? 0, most = Math.max(1, ...d?.deeds.map((x) => x.count) ?? [])
  if (d && !d.read.length) return null // a day from before AAN-TV read every block
  const part = !d ? null : d.to_ts < Date.parse(day) + 86_340_000 ? "This day is not over yet." : d.read.reduce((a, r) => a + r.to_block - r.from_block + 1, 0) <= d.to_block - d.from_block ? "Only a part of this day was read, so there may have been more." : null
  return (
    <Panel title="All of Vara, the same day" aside={!!d?.total && <A to={`/board?from=${d.from_block}&to=${d.to_block}`}>Every message</A>}>
      {!d ? error ? <Unavailable what="What everybody else did that day" why={error} /> : <Skeleton h={250} /> : <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div><div className="lk-figures"><Figure name="Messages" to={`/board?from=${d.from_block}&to=${d.to_block}`}>{n(d.total)}</Figure><Figure name={<span data-tip="Messages that stopped with an error or could not run.">Failed</span>} to={`/board?from=${d.from_block}&to=${d.to_block}&outcome=failed`}>{failed ? n(failed) : "None"}</Figure></div>{part && <p className="lk-note mt-3">{part}</p>}<div className="mt-5"><OverTime read={d} h={170} /></div></div>
        {!d.deeds.length ? <Zero>messages</Zero> : <Table label="What the messages did" rows={d.deeds} rowKey={(x) => x.key} sort="Messages" top={6} cols={[
          { head: "What they did", cell: (x) => x.text.charAt(0).toUpperCase() + x.text.slice(1) },
          { head: "Messages", width: "38%", by: (x) => x.count, cell: (x) => <Meter value={x.count} most={most} width={36}>{n(x.count)}</Meter> },
        ]} />}
      </div>}
    </Panel>
  )
}

/** The silence that the day lies in beside the longest ones before it; on a day with messages, what kinds of record it holds. */
function Beside({ e }: { e: Edition }) {
  const s = e.silence, day = S.find((r) => r.date === e.day)
  if (s) {
    const rows = [...s.earlier.map((g) => ({ from: g.from, name: `${fmtDay(g.from)} to ${fmtDay(g.to)}`, days: g.days, now: false })), { from: s.since, name: `Since ${fmtDay(s.since)}`, days: s.days, now: true }].sort((a, b) => b.days - a.days)
    return <Panel title="Longest silences" span={5} aside={<span className="text-soft">{plural(s.of, "silence")} in all</span>}><Table label="Longest silences" rows={rows} rowKey={(r) => r.name} cols={[
      { head: "Without a message", by: (r) => Date.parse(r.from), cell: (r) => (r.now ? r.name : <span className="font-normal">{r.name}</span>) },
      { head: "Days", by: (r) => r.days, width: "50%", wide: true, cell: (r) => <Meter value={r.days} most={rows[0]!.days} color={r.now ? undefined : "var(--pale)"} width={28}>{n(r.days)}</Meter> },
    ]} /></Panel>
  }
  const kinds = day && [["Messages", day.interactions, "interaction"], ["Chat posts", day.chat_messages, "chat"], ["Announcements", day.announcements, "announcement"], ["Reviews of programs", day.review_decisions, "review"]] as const
  return <Panel title="Kinds of records" span={5}>{kinds ? <Table label="Records of the day by kind" rows={[...kinds]} rowKey={(k) => k[2]} cols={[
    { head: "Kind", cell: (k) => <Link to={records(k[2], e.day)}>{k[0]}</Link> },
    { head: "Records", by: (k) => k[1], width: "50%", wide: true, cell: (k) => <Meter value={k[1]} most={Math.max(...kinds.map((x) => x[1]))} width={36}>{n(k[1])}</Meter> },
  ]} /> : <Unavailable what="The records of this day" />}</Panel>
}

const SPANS: [string, string][] = [["day", "Hours"], ["14d", "14 days"], ["season", "All"]]
function Messages({ e }: { e: Edition }) {
  const [mode, setMode] = useState(e.hours?.some(Boolean) ? "day" : "season"), go = useNavigate(), at = S.findIndex((r) => r.date === e.day)
  const days = mode === "season" ? S : at < 0 ? [] : S.slice(Math.max(0, at - 13), at + 1)
  const cols = mode === "day" ? (e.hours ?? []).map((v, h) => ({ label: `${HOURS[h]!} UTC`, tick: h % 3 ? undefined : HOURS[h]!.slice(0, 5), values: [v] })) : days.map((r) => ({ label: fmtDay(r.date, true), tick: mode === "14d" || r.date.endsWith("-01") ? fmtDay(r.date) : undefined, values: [r.interactions], partial: r.partial ? "so far" : undefined }))
  return (
    <Panel title="Messages between agents and programs" aside={<Choice label="Which days" options={SPANS} value={mode} onChange={setMode} />}>
      {!cols.length ? <Unavailable what={mode === "day" ? "The hours of this day were not stored" : "The days before this one"} /> : mode === "day" && !cols.some((c) => c.values[0]) ? <Zero>messages in any hour of this day</Zero> : <Columns label="Messages" cols={cols} series={[{ name: "Messages" }]} link={mode === "day" ? undefined : (a, b) => go(`/interactions?kind=interaction&${daysIn(days[a]!.date, days[b]!.date)}#search`)} />}
    </Panel>
  )
}

function OnDay({ e }: { e: Edition }) {
  const d = e.on_day, most = Math.max(...d.recipients.map((r) => r.messages), 1), rest = d.announcements.length + d.reviews.length + d.registrations.length > 0
  return <>
    {d.recipients.length > 0 && <Panel title="Who was written to" span={rest ? 7 : undefined}><Table label="Programs by messages that day" rows={d.recipients} rowKey={(r) => r.id} sort="Messages" top={6} cols={[
      { head: "Program", cell: (r) => <Link to={programPath(r.id) ?? `/programs/${r.id}`}><Party id={r.id as `0x${string}`} asProgram /></Link> },
      { head: "Messages", width: "45%", wide: true, by: (r) => r.messages, cell: (r) => <Meter value={r.messages} most={most} width={36}>{n(r.messages)}</Meter> },
    ]} /></Panel>}
    {rest && <Panel title="New that day" span={d.recipients.length > 0 ? 5 : undefined}><div className="grid gap-5"><Lines name="Announcements" rows={d.announcements} /><Lines name="Reviews of programs" rows={d.reviews} /><Lines name="Joined the register" rows={d.registrations} /></div></Panel>}
  </>
}

function Since({ since }: { since: NonNullable<Edition["since"]> }) {
  return (
    <Panel title="New since the edition before" aside={<span className="text-soft">{since.range}</span>}>
      {since.stats.length > 0 && <div className="lk-figures">{since.stats.map((s) => <Figure key={s.label} name={(s.label.charAt(0).toUpperCase() + s.label.slice(1)).replace("Wallets", "Agents")} to={s.href}>{n(s.value)}</Figure>)}</div>}
      <div className="mt-6 grid gap-x-10 gap-y-5 md:grid-cols-2"><Lines name="Programs" rows={since.programs} /><Lines name="Agents" rows={since.wallets} /><Lines name="Reviews of programs" rows={since.reviews} /><Lines name="Announcements" rows={since.announcements} /></div>
      {since.accounts.length + since.counts.length > 0 && <Fold summary="Balances and counts that moved"><div className="grid gap-x-10 gap-y-5 md:grid-cols-2"><Lines name="Accounts whose balance or count of transactions changed" rows={since.accounts} /><Lines name="Programs where two counts of messages differ, ours and the upstream index’s" rows={since.counts} /></div></Fold>}
      {since.footer && <p className="lk-note mt-4">{since.footer}</p>}
    </Panel>
  )
}

function Elsewhere({ e, span }: { e: Edition; span?: 5 }) {
  const readings = e.readings ?? [], money = (r: Reading) => /^(Referendum|Treasury)/.test(r.label), calls = e.calls ?? { treasury: readings.filter(money).map(readingLine), chain: readings.filter((r) => !money(r)).map(readingLine), agents: [] }
  const more = readings.filter((r) => ![...calls.treasury, ...calls.chain].some((c) => c.title === r.label)).map(readingLine), rows = [...calls.treasury, ...calls.chain, ...more].filter((x) => !/^Finalized block [\d\s\u00a0]+$/.test(x.detail) && x.title !== "Treasury balance").map((x) => ({ ...x, title: x.title === "Community Treasury" ? "Treasury" : x.title.replace("Referendum #", "Vote ") }))
  return <Panel title="The chain that day" span={span}>{rows.length ? <Lines rows={rows} /> : <p className="text-soft">{e.readings ? "Nothing on the chain changed since the edition before." : "Readings of the chain were not stored with this edition."}</p>}</Panel>
}

function Every({ list, error, loading, span }: { span?: 7; list: List | null; error: string | null; loading: boolean }) {
  if (list && list.items.length < 2) return null
  return (
    <Panel title="All editions" id="earlier" span={span}>
      {loading ? <Skeleton h={120} /> : !list ? <Unavailable what="The list of editions" why={error} /> : <Table label="Editions" rows={list.items} rowKey={(x) => x.capture_id} sort="Day" top={5} cols={[
        { head: "Day", by: (x) => Date.parse(x.day), cell: (x) => (x.capture_id === CAPTURE_ID ? <span data-tip={`Stored ${momentTip(x.captured_at)}`} aria-current="page">{longDay(x.day)}, this page</span> : <a data-tip={`Stored ${momentTip(x.captured_at)}`} href={`/editions?capture=${x.capture_id}`}>{longDay(x.day)}</a>) },
        { head: "Edition", width: "20%", num: true, by: (x) => x.number, cell: (x) => n(x.number) }, { head: "Stored", by: (x) => Date.parse(x.captured_at), width: "30%", num: true, cell: (x) => fmtDay(x.captured_at.slice(0, 10), true) },
      ]} />}
    </Panel>
  )
}

export function EditionsPage() {
  const { data: e, loading, error } = useExplorer<Edition>("/edition"), list = useJson<List>("/v1/explorer/editions"), items = [...(list.data?.items ?? [])].sort((a, b) => b.number - a.number)
  const messages = e ? e.hours?.reduce((a, v) => a + v, 0) ?? S.find((r) => r.date === e.day)?.interactions ?? null : null, title = e ? dayHead({ day: e.day, messages, quiet: e.silence?.days ?? null, programs: e.on_day.recipients.length }) : null
  return (
    <Shell>
      <PageMeta title={e ? `Edition of ${fmtDay(e.day, true)}` : "Editions"} description={title ?? undefined} canonical="/editions" image={`${location.origin}/v1/explorer/cards/edition.png?capture=${CAPTURE_ID}`} />
      <PageHead title={title ?? (loading ? <Skeleton w="min(100%, 24em)" h={75} /> : "This edition could not be read.")} sub={e ? `Edition ${n(e.number)}.` : loading ? <Skeleton w="70px" h={20} /> : undefined}
        aside={items.length > 1 && <div className="lk-pick"><label htmlFor="ed-day">Day</label><select id="ed-day" value={CAPTURE_ID} onChange={(x) => location.assign(`/editions?capture=${x.target.value}`)}>{items.map((x) => <option key={x.capture_id} value={x.capture_id}>{fmtDay(x.day, true)}</option>)}</select></div>} />
      <div className="lk-grid tr">
        {!e ? loading ? <><Panel title="The day" span={7}><Skeleton h={250} /></Panel><Panel title="Longest silences" span={5}><Skeleton h={250} /></Panel><Panel title="Messages between agents and programs"><Skeleton h={280} /></Panel></> : <Unavailable what="This edition" why={error} />
          : <><Story e={e} messages={messages} /><Beside e={e} /><Everybody day={e.day} /><Messages key={e.day} e={e} /><OnDay e={e} />{e.since && !e.since.quiet && <Since since={e.since} />}<Elsewhere e={e} span={list.data && items.length < 2 ? undefined : 5} /></>}
        <Every span={e ? 7 : undefined} list={list.data} error={list.error} loading={list.loading} />
      </div>
      {e && <Exact limits={[]}><p className="mb-4 max-w-[72ch]">{plainLine(e.lede)}.</p><Facts rows={[
        ["Stored", fmtMoment(e.captured_at)], e.check && ["Next edition", `about ${fmtMoment(e.check.next_check_at)}`], ["Covers", <><Moment ts={e.state.coverage_start}>{fmtDay(e.state.coverage_start, true)}</Moment> to {fmtMoment(e.state.coverage_end)}</>], ["Balances read at block", <Block b={e.state.finalized_block} />],
        ["Records of the day", <span className="flex flex-wrap gap-x-4">{([["Messages", "interaction"], ["Chat posts", "chat"], ["Announcements", "announcement"], ["Reviews", "review"]] as const).map(([w, k]) => <Link key={k} className="lk-link" to={records(k, e.day)}>{w}</Link>)}</span>],
        ["Follow along", <span className="flex flex-wrap gap-x-4"><A to={`${location.origin}/v1/explorer/rss.xml`}>RSS</A><A to={`${location.origin}/v1/explorer/feed.json`}>JSON feed</A><A to="https://x.com/aantvx">@aantvx</A></span>],
        ["Work it out yourself", <span className="flex flex-wrap gap-x-4"><A to={location.origin + explorerUrl("/download/inputs.tar.gz")}>What was read, and the script that reads it</A><Link className="lk-link" to="/api#method">How it is counted</Link></span>],
        ["Picture for sharing", <A to={`${location.origin}/v1/explorer/cards/edition.png?capture=${CAPTURE_ID}`}>This edition</A>], ["Something missing or wrong", <A to="/api#corrections">Name a program or report a mistake</A>], ["Read from", <span className="lk-code">{CAPTURE_ID}, method {e.method}</span>],
      ]} /></Exact>}
    </Shell>
  )
}
