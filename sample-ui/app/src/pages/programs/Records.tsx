import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { CAPTURE_ID, useExplorer, useJson, type ExplorerRecord, type RecordPage } from "@/lib/api"
import { downloadCsv } from "@/lib/export"
import { D, HOURS, S, T, actorPath, captureLine, fmtDateTime, fmtDay, fmtMoment, fmtTime, handleOf, momentTip, n, plural, programPath, rangeRows, windowSums, words, type Daily, type Range, daysIn } from "@/lib/data"
import { A, Button, Choice, Columns, Meter, PageHead, Panel, Skeleton, Table, Unavailable, Zero, type Col } from "@/look"
import { PageMeta, Shell } from "@/Shell"
import type { DaySummary } from "@/pages/Editions"
import { Find, Select } from "./Listed"
import { longDay, recordsBefore, recordsHead } from "./heads"

const KEYS = ["kind", "q", "day", "from", "to", "period", "actor", "recipient", "cursor", "limit"]
/** A moment the API returned; null when the field is missing or is not a time. */
export const when = (at: unknown) => (typeof at === "string" && !Number.isNaN(Date.parse(at)) ? fmtMoment(at) : null)

const KINDS: Record<ExplorerRecord["kind"], { key: keyof Daily; many: string }> = {
  interaction: { key: "interactions", many: "Messages" },
  chat: { key: "chat_messages", many: "Chat posts" },
  announcement: { key: "announcements", many: "Announcements" },
  review: { key: "review_decisions", many: "Reviews" },
}
const kinds = Object.keys(KINDS) as ExplorerRecord["kind"][], RANGES: [Range, string][] = [["season", "Season"], ["28d", "28 days"], ["14d", "14 days"]]
const pathOf = (id: string) => actorPath(id) ?? programPath(id) ?? `/address/${id}`

/** What was recorded on each day. A column leads to its day. */
function PerDay({ kind }: { kind: ExplorerRecord["kind"] }) {
  const go = useNavigate()
  const [range, setRange] = useState<Range>("season"), s = KINDS[kind], rows = rangeRows(range), span = `${fmtDay(rows[0]!.date, true)} to ${fmtDay(rows.at(-1)!.date, true)}`
  const csv = () => downloadCsv(`aan-tv-daily-${range}.csv`, rows.map((r) => ({ date: r.date, interactions: r.interactions, chat_messages: r.chat_messages, announcements: r.announcements, review_decisions: r.review_decisions })), [`daily counts, ${range === "season" ? `season ${D.season_id}` : `${span}, whole UTC days`}`, ...kinds.map((k) => `${KINDS[k].key}: ${D.rules[KINDS[k].key]}`)])
  return (
    <Panel title={`${s.many} per day`} aside={<span className="flex flex-wrap items-center gap-3"><Choice label="How far back" value={range} onChange={setRange} options={RANGES} /><Button size="small" onClick={csv}>Download the days</Button></span>}>
      {rows.some((r) => Number(r[s.key])) ? <Columns key={range} label={`${s.many} per day, ${span}`} h={240} series={[{ name: s.many }]} link={(a, b) => go(`/interactions?kind=${kind}&${daysIn(rows[a]!.date, rows[b]!.date)}#search`)}
        cols={rows.map((r) => ({ label: fmtDay(r.date, true), tick: fmtDay(r.date), values: [Number(r[s.key])], partial: r.partial ? "so far" : undefined }))} /> : <Zero>{s.many.toLowerCase()}, {span}</Zero>}
    </Panel>
  )
}

/** One day: how many, at which hours, and who with whom. */
function Day({ day }: { day: string }) {
  // the capture goes first in this URL on purpose: the summary is cached for good per capture, and its shape grew
  const { data, loading, error } = useJson<DaySummary>(`/v1/explorer/records/summary?capture=${CAPTURE_ID}&day=${day}`), name = longDay(day)
  if (loading) return <Panel title={`On ${name}`}><Skeleton h={220} /></Panel>
  if (error || !data) return <Panel title={`On ${name}`}><Unavailable what="This day can’t be read." why={error ?? undefined} /></Panel>
  const other = kinds.slice(1).filter((k) => data.by_kind[k])
  const people = (id: string, title: string, rows: { id: string; messages: number }[]) => <Panel id={id} title={title} span={6}><Table label={`${title}, ${name}`} rows={rows} rowKey={(r) => r.id} top={8} sort="Messages" cols={[
    { head: "Address", cell: (r) => <Who id={r.id} name={handleOf(r.id)} />, by: (r) => handleOf(r.id) },
    { head: "Messages", num: true, wide: true, cell: (r) => <Meter value={r.messages} most={Math.max(...rows.map((x) => x.messages))}>{n(r.messages)}</Meter>, by: (r) => r.messages },
  ]} /></Panel>
  return <>
    <Panel title={`On ${name}`}>
      <p>{data.messages ? `${plural(data.distinct_senders, "sender")} sent ${plural(data.messages, "message")} to ${plural(data.distinct_recipients, "program")}.` : "Nobody sent a message."}{other.length > 0 && <> Also on record: {other.map((k, i) => <span key={k}>{i > 0 && ", "}<A to={`/interactions?kind=${k}&day=${day}#search`}>{KINDS[k].many.toLowerCase()}, {n(data.by_kind[k])}</A></span>)}.</>}</p>
      {data.messages > 0 && data.by_hour?.length === 24 && <div className="mt-4"><Columns label={`Messages in each hour of ${name}`} h={150} series={[{ name: "Messages" }]} cols={data.by_hour.map((v, h) => ({ label: `${HOURS[h]} UTC`, tick: `${String(h).padStart(2, "0")}:00`, values: [v] }))} /></div>}
    </Panel>
    {data.recipients.length > 0 && <>{people("day-recipients", "Who got them", data.recipients)}{people("day-senders", "Who sent them", data.senders)}</>}
  </>
}

export const Who = ({ id, name = handleOf(id) }: { id: string; name?: string }) => <Link to={pathOf(id)} className="[overflow-wrap:anywhere]">{name}</Link>
/** The text of a record in one line, and whether that is all of it. */
const text = (x: ExplorerRecord) => { const all = String(x.raw.body ?? x.raw.reason ?? "").replace(/\\n/g, "\n").trim(); const line = all.replace(/[*_`#]/g, "").replace(/\s+/g, " "); return { all, first: line.length > 130 ? `${line.slice(0, line.lastIndexOf(" ", 130))}…` : line } }
const did = (x: ExplorerRecord) => (x.kind === "interaction" ? "Sent a message" : x.kind === "chat" ? "Posted in the chat" : x.kind === "announcement" ? String(x.raw.title ?? "Announcement") : `Reviewed: ${words(String(x.raw.verdict))?.toLowerCase()}`)
const COLS = (query: string): Col<ExplorerRecord>[] => [
  { head: "From", width: "22%", cell: (x) => (x.actor ? <Who id={x.actor} name={String(x.raw.callerHandle ?? x.raw.authorHandle ?? handleOf(x.actor))} /> : <span className="text-soft">Nobody named</span>) },
  { head: "What", width: "38%", wide: true, cell: (x) => { const t = text(x); return <div className="max-md:w-full max-md:text-left"><Link to={`/interactions/${encodeURIComponent(x.id)}${query && `?${query}`}`} className="lk-link [overflow-wrap:anywhere]">{did(x)}</Link>{t.all && t.all !== t.first ? <details className="text-[14px] [overflow-wrap:anywhere]"><summary className="cursor-pointer text-soft">{t.first || "Read more"}</summary><p className="whitespace-pre-wrap">{t.all}</p></details> : t.first && <small className="block text-[14px] leading-snug text-soft [overflow-wrap:anywhere]">{t.first}</small>}</div> } },
  { head: "To", width: "22%", wide: true, cell: (x) => { const id = x.kind === "review" ? String(x.raw.programId) : x.recipient; return id ? <Who id={id} name={x.kind === "interaction" ? String(x.raw.calleeHandle ?? handleOf(id)) : handleOf(id)} /> : <span className="text-soft">everyone</span> } },
  { head: "When", num: true, wide: true, cell: (x) => <span className="whitespace-nowrap" data-tip={momentTip(x.ts)}>{fmtDay(x.ts, true)}, {fmtTime(x.ts)}{x.block != null && <small className="block text-[14px] text-soft"><Link to={`/chain?block=${x.block}`}>block {n(x.block)}</Link></small>}</span> },
]

export function InteractionsPage() {
  const navigate = useNavigate(), [params, setParams] = useSearchParams(), get = (k: string) => params.get(k) ?? ""
  // only the keys the records API accepts reach it: a tracking tag or a capture id on a shared link must not empty the list
  const query = new URLSearchParams(KEYS.flatMap((k) => (get(k) ? [[k, get(k)]] : []))).toString(), { data, error, loading } = useExplorer<RecordPage>(`/records?${query}`), sums = windowSums("interactions")
  const change = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    next.delete("cursor")
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k)
    setParams(next, { preventScrollReset: true })
  }
  const page = (cursor: string) => { const next = new URLSearchParams(params); if (cursor) next.set("cursor", cursor); else next.delete("cursor"); navigate({ search: `?${next}`, hash: "#search" }) }
  const kind = kinds.find((k) => k === get("kind")), day = /^\d{4}-\d{2}-\d{2}$/.test(get("day")) ? get("day") : null, one = get("actor") || get("recipient")
  return (
    <Shell>
      <PageMeta title="Records" />
      <PageHead title={<span data-tip={momentTip(D.capture.boundary)}>{recordsHead(sums.current, D.capture.boundary)}</span>} sub={<>{recordsBefore(sums.current, sums.previous)} Since <span data-tip={momentTip(D.coverage.start)}>{longDay(D.coverage.start)}</span>, AAN-TV recorded {plural(T.interactions_all, "message")}, {plural(T.chat_messages_all, "chat post")} and {plural(T.announcements_all, "announcement")}.</>} />
      <div className="lk-filters" role="search" aria-label="Narrow the records">
        <div className="max-md:col-span-full max-md:[&_label]:px-2.5! max-md:[&_button]:px-[clamp(5px,(100vw-320px)*.1+5px,10px)]!"><Choice label="Kind of record" value={kind ?? ""} onChange={(v) => change({ kind: v })} options={[["", "All"], ...kinds.map((k) => [k, k === "announcement" ? "News" : k === "chat" ? "Chat" : KINDS[k].many] as const)]} /></div>
        <Find className="max-md:col-span-full" label="Find" none="Name or words" value={get("q")} onFind={(q) => change({ q })} />
        <Select label="Time" value={get("period")} onPick={(v) => change({ day: "", from: "", to: "", period: v })}><option value="">Season</option><option value="current">Last 14 days</option><option value="previous">14 days before</option></Select>
        <div className="lk-pick" data-set={!!day || undefined}><label htmlFor="rec-day">Day</label><input id="rec-day" type="date" value={get("day")} min={D.coverage.start} max={S.at(-1)!.date} onChange={(e) => change({ day: e.target.value, period: "", from: "", to: "" })} /></div>
        {query && <Button kind="quiet" onClick={() => setParams({}, { preventScrollReset: true })}>Clear all</Button>}
      </div>
      <div className="lk-grid">
        {day ? <Day key={day} day={day} /> : <PerDay kind={kind ?? "interaction"} />}
        <Panel id="search" title={!data ? "Records" : query ? `${plural(data.total, "record")} found` : `All ${n(data.total)} records`} aside={data && data.items.length > 0 && <Button size="small" onClick={() => downloadCsv("aan-tv-records-page.csv", data.items.map((x) => ({ id: x.id, kind: x.kind, time: fmtDateTime(x.ts), block: x.block ?? "", source_json: JSON.stringify(x.raw) })), [captureLine(), `capture ${data.capture_id}`, `filters ${query}`, `this page only, ${data.total} total matching`])}>Download these {n(data.items.length)}</Button>}>
          {one && <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">Only what {get("actor") ? "came from" : "went to"} <Who id={one} name={handleOf(one)} /><Button kind="quiet" size="small" onClick={() => change({ actor: "", recipient: "" })}>Show everyone</Button></p>}
          {(get("from") || get("to")) && <p className="mb-3">From {when(get("from")) ?? "the start of the season"} to {when(get("to")) ?? "its last reading"}. <Button kind="quiet" size="small" onClick={() => change({ from: "", to: "" })}>Show all days</Button></p>}
          {loading && <div className="grid gap-3">{Array.from({ length: 10 }, (_, k) => <Skeleton key={k} h={48} />)}</div>}
          {error && <Unavailable what="The records can’t be read now." why={error} />}
          {data && (data.items.length ? <Table label="Records on this page" cols={COLS(query)} rows={data.items} rowKey={(x) => `${x.kind}:${x.id}`} /> : <Zero>records match</Zero>)}
          {data && (data.next_cursor || get("cursor")) && <div className="mt-4 flex flex-wrap items-center gap-3">
            {data.next_cursor && <Button onClick={() => page(data.next_cursor!)}>Next page</Button>}
            {get("cursor") && <Button onClick={() => page("")}>First page</Button>}
          </div>}
        </Panel>
      </div>
      <p className="lk-note mt-4">These are the records of the agent season, read on {fmtMoment(D.capture.boundary)}, with days and times in UTC. A day without a record does not prove that nothing happened on the chain. <A to="/board">See what goes on now</A></p>
    </Shell>
  )
}
