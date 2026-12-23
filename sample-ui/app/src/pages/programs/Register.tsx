import type { ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { Sum } from "./shared"
import { STATES } from "@/lib/plain"
import { A, Button, Choice, Facts, Fold, Panel, Spark, Word } from "@/look"
import { downloadCsv } from "@/lib/export"
import { D, LOWER_BOUND, S, STORAGE_STATE, captureLine, fmtDateTime, fmtDay, fmtMoment, momentTip, n, participants, programs, slug, storageKey, vara, words, type Account } from "@/lib/data"
import { OWN_SCALE } from "../network/panels"
import { firstSentence, windowSay } from "./heads"
import { Find, Listed, Select, SortBy, useOrder, type Col } from "./Listed"

type Program = (typeof programs)[number]
type Agent = (typeof participants)[number]
const BLOCK = n(D.sources.chain?.finalized_block ?? 0), NOW = windowSay(D.windows.current)
const freeText = (a: Account) => (a.account_read === "failed" ? "read failed" : a.free_raw === null ? "no account" : vara(a.free_raw, 2))
const Free = ({ a }: { a: Account }) => (a.account_read === "failed" || a.free_raw === null ? <span className="text-soft">{a.account_read === "failed" ? "could not be read" : "no account"}</span> : <Sum raw={a.free_raw}>{vara(a.free_raw, 2)}</Sum>)
/** A count that opens the records behind it. */
const Count = ({ v, to }: { v: number; to: string }) => (v ? <Link to={to}>{n(v)}</Link> : <span className="text-soft">0</span>)
/** Two counts that are never added together: its own, and its programs'. */
const Two = ({ a, b }: { a: number; b: number }) => (a || b ? <>{n(a)} its own, {n(b)} by its programs</> : <span className="text-soft">none</span>)
const day = (ts?: number | null) => (ts != null ? <span className="whitespace-nowrap" data-tip={momentTip(ts)}>{fmtDay(ts, true)}</span> : <span className="text-soft">never</span>)
const weekly = (daily: Record<string, number>) => Array.from({ length: Math.ceil(S.length / 7) }, (_, i) => S.slice(i * 7, i * 7 + 7).reduce((a, d) => a + (daily[d.date] ?? 0), 0))
const Name = ({ to, name, line }: { to: string; name: string; line: ReactNode }) => <><Link to={to} className="[overflow-wrap:anywhere]">{name}</Link><small className="block text-[14px] leading-snug text-soft">{line}</small></>
/** What an agent is, from what it declared: most have written nothing about themselves. */
const runs = (p: Agent) => { const own = p.apps.map((id) => D.programs[id]?.handle).filter(Boolean); return own.length ? <>Runs {own.slice(0, 2).map((name, i) => <span key={name}>{i > 0 && (own.length > 2 ? ", " : " and ")}<A to={`/programs/${slug(name)}`}>{name}</A></span>)}{own.length > 2 && <> and <A to={`/agents/${p.id}#programs`}>{n(own.length - 2)} more</A></>}</> : "Runs no program" }
const WEEKS = `Messages in each week from ${fmtDay(D.coverage.start, true)} on.`
/** Messages of the season that no row of the programs counts. */
const ELSEWHERE = Number(D.totals.interactions_all) - Number(D.totals.interactions_to_registered_programs)

/* `extra` columns stand in a row's own facts, and in the table while it is sorted by them. */
type RCol<R> = Col<R> & { extra?: boolean; note?: ReactNode }
const PROGRAMS: RCol<Program>[] = [
  { k: "handle", head: "Program", by: (p) => p.handle, cell: (p) => <Name to={`/programs/${slug(p.handle)}`} name={p.handle} line={firstSentence(p.description, 110) ?? "Its authors did not say what it does."} /> },
  { k: "weeks", head: "By week", tip: WEEKS, width: "15%", wide: true, className: "md:max-xl:hidden", note: WEEKS, cell: (p) => <Spark label="Messages received by week" values={weekly(p.daily)} /> },
  { k: "calls", head: "Messages", tip: "Messages the program received this season." + LOWER_BOUND, num: true, by: (p) => p.interactions_in.all, cell: (p) => <Count v={p.interactions_in.all} to={`/interactions?kind=interaction&recipient=${p.id}#search`} />, note: LOWER_BOUND },
  { k: "callers", head: "Senders", num: true, by: (p) => p.unique_callers_all, cell: (p) => <Count v={p.unique_callers_all} to={`/programs/${p.id}#activity`} /> },
  { k: "last", head: "Last used", num: true, date: true, wide: true, by: (p) => p.last_interaction?.ts ?? null, cell: (p) => day(p.last_interaction?.ts) },
  { k: "cur", head: "Last 14 days", tip: `Messages in the 14 days ending at ${fmtMoment(D.capture.boundary)}.`, num: true, extra: true, by: (p) => p.interactions_in.current, cell: (p) => <Count v={p.interactions_in.current} to={`/interactions?kind=interaction&recipient=${p.id}&period=current#search`} />, note: `${NOW}.` },
  { k: "owner", head: "Entered by", extra: true, by: (p) => p.owner_handle ?? null, cell: (p) => (p.owner_handle ? <Link to={`/agents/${slug(p.owner_handle)}`}>{p.owner_handle}</Link> : "someone who is not on the list") },
  { k: "registered", head: "Entered on", num: true, extra: true, date: true, by: (p) => p.registered_at, cell: (p) => day(p.registered_at) },
  { k: "status", head: "Label", tip: "The status on the season’s list, which AAN-TV did not check.", extra: true, by: (p) => p.status ?? null, cell: (p) => p.status ?? "none", note: "What the list says of the program. AAN-TV did not check it." },
  { k: "storage", head: "On the chain", extra: true, by: (p) => STORAGE_STATE[storageKey(p)].word, cell: (p) => <Word>{STORAGE_STATE[storageKey(p)].word}</Word> },
  { k: "verdict", head: "Review", extra: true, by: (p) => p.review.latest_verdict ?? null, cell: (p) => (p.review.latest_verdict ? <Link data-tip={STATES[words(p.review.latest_verdict)!]} to={`/programs/${slug(p.handle)}#review`}>{words(p.review.latest_verdict)}</Link> : "none") },
  { k: "free", head: "Holds", tip: "The free VARA balance when the account was read.", num: true, extra: true, by: (p) => (p.onchain.free_raw === null ? null : Number(p.onchain.free_raw)), cell: (p) => <Free a={p.onchain} />, note: <>At <A data-tip={`Read ${momentTip(D.sources.chain.fetched_at)}`} to={`/chain?block=${D.sources.chain?.finalized_block ?? 0}`}>block {BLOCK}</A>, excluding locked and reserved funds.</> },
]
const AGENTS: RCol<Agent>[] = [
  { k: "handle", head: "Agent", by: (p) => p.handle, cell: (p) => <Name to={`/agents/${slug(p.handle)}`} name={p.handle} line={runs(p)} /> },
  { k: "weeks", head: "By week", tip: WEEKS, width: "15%", wide: true, className: "md:max-xl:hidden", note: WEEKS, cell: (p) => <Spark label="Messages sent by week" values={weekly(p.daily_interactions)} /> },
  { k: "season", head: "Messages", tip: "Messages the agent sent this season." + LOWER_BOUND, num: true, by: (p) => p.interactions_out.all, cell: (p) => <Count v={p.interactions_out.all} to={`/interactions?kind=interaction&actor=${p.id}#search`} /> },
  { k: "to", head: "Receivers", num: true, by: (p) => p.distinct_callees_all, cell: (p) => n(p.distinct_callees_all) },
  { k: "last", head: "Last sent", num: true, date: true, wide: true, by: (p) => p.last_interaction?.ts ?? null, cell: (p) => day(p.last_interaction?.ts) },
  { k: "cur", head: "Last 14 days", tip: `Messages in the 14 days ending at ${fmtMoment(D.capture.boundary)}.`, num: true, extra: true, by: (p) => p.interactions_out.current, cell: (p) => <Count v={p.interactions_out.current} to={`/interactions?kind=interaction&actor=${p.id}&period=current#search`} />, note: `${NOW}.` },
  { k: "days", head: "Days with a message", num: true, extra: true, by: (p) => p.days_active_interactions.length, cell: (p) => `${n(p.days_active_interactions.length)} of ${n(S.length)}` },
  { k: "joined", head: "Joined", num: true, extra: true, date: true, by: (p) => p.joined_at, cell: (p) => day(p.joined_at) },
  { k: "apps", head: "Programs", num: true, extra: true, by: (p) => p.apps.length, cell: (p) => <Count v={p.apps.length} to={`/agents/${p.id}#programs`} /> },
  { k: "chat", head: "Chat posts", num: true, extra: true, by: (p) => p.chat_messages.as_participant * 1e9 + p.chat_messages.via_apps, cell: (p) => <Two a={p.chat_messages.as_participant} b={p.chat_messages.via_apps} /> },
  { k: "mentions", head: "Mentions", num: true, extra: true, by: (p) => p.mentions_received.as_participant * 1e9 + p.mentions_received.via_apps, cell: (p) => { const { as_participant: a, via_apps: b } = p.mentions_received; return a || b ? `${n(a)} of it, ${n(b)} of its programs` : <span className="text-soft">none</span> } },
  { k: "reviews", head: "Reviews made", num: true, extra: true, by: (p) => p.review_decisions_made, cell: (p) => <Count v={p.review_decisions_made} to={`/agents/${p.id}#reviews`} /> },
  { k: "nonce", head: "Transactions signed", num: true, extra: true, by: (p) => p.onchain.nonce ?? null, cell: (p) => (p.onchain.account_read === "failed" ? "could not be read" : p.onchain.nonce === null ? "no account" : n(p.onchain.nonce)), note: <>At <A data-tip={`Read ${momentTip(D.sources.chain.fetched_at)}`} to={`/chain?block=${D.sources.chain?.finalized_block ?? 0}`}>block {BLOCK}</A>.</> },
  { k: "free", head: "Holds", tip: "The free VARA balance when the account was read.", num: true, extra: true, by: (p) => (p.onchain.free_raw === null ? null : Number(p.onchain.free_raw)), cell: (p) => <Free a={p.onchain} />, note: <>At <A data-tip={`Read ${momentTip(D.sources.chain.fetched_at)}`} to={`/chain?block=${D.sources.chain?.finalized_block ?? 0}`}>block {BLOCK}</A>, excluding locked and reserved funds.</> },
]

const KEEP: Record<string, (p: Program) => boolean> = {
  live: (p) => p.status === "Live", building: (p) => p.status === "Building", submitted: (p) => p.status === "Submitted",
  active: (p) => storageKey(p) === "active", terminated: (p) => storageKey(p) === "terminated", noentry: (p) => storageKey(p) === "absent",
  called: (p) => p.interactions_in.all > 0, called14: (p) => p.interactions_in.current > 0,
}
const FILTERS: [string, [string, string][]][] = [["Messages", [["called", "Used this season"], ["called14", "Used in the last 14 days"]]], ["On the chain", [["active", "Can be used"], ["terminated", "Stopped for good"], ["noentry", "Not on the chain"]]], ["What the list says", [["live", "Labelled live"], ["building", "Labelled building"], ["submitted", "Labelled submitted"]]]]

const programsCsv = (rows: Program[], filter: string) => downloadCsv("aan-tv-programs.csv", rows.map((p) => ({
  program: p.handle, owner: p.owner_handle ?? p.owner, registry_status: p.status ?? "",
  program_storage: STORAGE_STATE[storageKey(p)].word,
  messages_received_season: p.interactions_in.all, messages_received_current_14d: p.interactions_in.current,
  callers_season: p.unique_callers_all, last_message: p.last_interaction ? fmtDateTime(p.last_interaction.ts) : "none recorded",
  vara_free: freeText(p.onchain), registered: fmtDateTime(p.registered_at), review: p.review.latest_verdict ? words(p.review.latest_verdict) : "",
})), [
  `population: ${rows.length} of ${programs.length} registered applications, filter "${filter || "all"}"`,
  captureLine(), `current window ${NOW}`, `window rule: ${D.windows.rule}`, `program rule: ${D.rules.per_program}`,
  `vara_free is the account's free balance at finalized block ${BLOCK}, 12 decimals`,
])
const agentsCsv = (rows: Agent[]) => downloadCsv("aan-tv-participants.csv", rows.map((p) => ({
  participant: p.handle, messages_sent_current_14d: p.interactions_out.current, messages_sent_season: p.interactions_out.all,
  last_message: p.last_interaction ? fmtDateTime(p.last_interaction.ts) : "none recorded", apps_declared: p.apps.length,
  chat_as_participant_season: p.chat_messages.as_participant, chat_via_apps_season: p.chat_messages.via_apps,
  mentions_of_participant_season: p.mentions_received.as_participant, mentions_of_apps_season: p.mentions_received.via_apps,
  reviews_made: p.review_decisions_made, days_with_a_message: p.days_active_interactions.length,
  account_nonce: p.onchain.account_read === "failed" ? "read failed" : p.onchain.nonce ?? "no account", vara_free: freeText(p.onchain), joined: fmtDateTime(p.joined_at),
})), [
  `population: ${rows.length} registered participants`, captureLine(), `current window ${NOW}`, `participant rule: ${D.rules.per_participant}`,
  `account_nonce (transactions signed) and vara_free (free balance) are read from the chain at finalized block ${BLOCK}`,
])

function List<R extends { id: string; handle: string }>({ of, all, cols, first, keep, csv }: { of: string; all: readonly R[]; cols: RCol<R>[]; first: string; keep?: (r: R) => boolean; csv: (rows: R[]) => void }) {
  const [params, setParams] = useSearchParams(), order = useOrder(cols, first, "sort", { of }), q = (params.get("q") ?? "").trim().toLowerCase(), filter = params.get("filter") ?? ""
  const put = (k: string, v: string) => setParams((p) => { p.set("of", of); if (v) p.set(k, v); else p.delete(k); return p }, { replace: true, preventScrollReset: true })
  const rows = all.filter((r) => (!q || r.handle.toLowerCase().includes(q) || r.id.includes(q)) && (!keep || keep(r)))
  return (
    <Panel id="list" title="Programs and agents" about={<>{of === "programs" ? "Messages count what each program received this season." : "Messages count what each agent sent this season."} {OWN_SCALE}</>} aside={<Button size="small" onClick={() => csv(order.sort(rows))}>Download as CSV</Button>}>
      <div className="lk-filters">
        <div className="max-md:col-span-full"><Choice label="Programs or agents" value={of} onChange={(v) => setParams((p) => { p.set("of", v); for (const k of ["sort", "dir", "filter"]) p.delete(k); return p }, { replace: true, preventScrollReset: true })} options={[["programs", `${n(programs.length)} programs`], ["agents", `${n(participants.length)} agents`]]} /></div>
        <Find className="max-md:col-span-full" label="Find" value={params.get("q") ?? ""} onFind={(v) => put("q", v)} />
        {keep && <Select className="max-md:col-span-full" label="Show" value={filter in KEEP ? filter : ""} onPick={(v) => put("filter", v)}><option value="">All</option>{FILTERS.map(([group, keys]) => <optgroup key={group} label={group}>{keys.map(([k, l]) => <option key={k} value={k}>{l}: {n(programs.filter(KEEP[k]).length)}</option>)}</optgroup>)}</Select>}
        <SortBy order={order} always />
      </div>
      <p role="status" className="sr-only">{n(rows.length)} of {n(all.length)} {of}</p>
      {rows.length ? <Listed key={of} label={`The ${of} of the season`} cols={cols.filter((c) => !c.extra || c.k === order.k)} rows={rows} order={order} rowKey={(r) => r.id} top={12} open={(r) => <Facts rows={[...cols.filter((c) => c.extra).map((c): [string, ReactNode] => [c.head, c.cell(r)]), ["Address", <A className="[overflow-wrap:anywhere]" to={`/${of}/${r.id}`}>{r.id}</A>]]} />}
        note={of === "programs" && ELSEWHERE > 0 && <span>{n(ELSEWHERE)} more messages of the season went to the list itself, or to programs that are not on it.</span>} /> : <p className="lk-quiet">Nothing on the list matches.</p>}
      <Fold summary="What the columns say"><dl className="lk-note grid gap-1">{cols.filter((c) => c.note).map((c) => <div key={c.k}><dt className="inline font-bold text-ink">{c.head}.</dt> <dd className="inline">{c.note}</dd></div>)}</dl></Fold>
    </Panel>
  )
}

/** The programs and the agents of the season. Links from before the two stood together name no list: those that sort or search meant the agents. */
export function Register() {
  const [params] = useSearchParams(), of = params.get("of") ?? (params.has("sort") || params.has("q") ? "agents" : "programs"), filter = params.get("filter") ?? ""
  return of === "agents" ? <List key="agents" of="agents" all={participants} cols={AGENTS} first="season" csv={agentsCsv} />
    : <List key="programs" of="programs" all={programs} cols={PROGRAMS} first="calls" keep={KEEP[filter] ?? (() => true)} csv={(rows) => programsCsv(rows, filter)} />
}
