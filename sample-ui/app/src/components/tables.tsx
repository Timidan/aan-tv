import { useMemo } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { Unavailable } from "@/Shell"
import { Chips, DayBars } from "./analytics"
import { TITLE, winLabel } from "./charts"
import { Info, TapTip } from "./viz"
import { ActorMark } from "./marks/ActorMark"
import { KIND_WORD } from "./marks/GlyphMark"
import { Ignite, IgniteGroup } from "./marks/Ignite"
import { downloadCsv } from "@/lib/export"
import { useClock } from "@/lib/freshness"
import { ageOf, LOWER_BOUND, D, S, STORAGE_STATE, type Account, captureLine, fmtDate, fmtDateTime, fmtDay, fmtMoment, handleOf, kindOf, n, participants, plural, programs, slug, storageKey, vara, words } from "@/lib/data"

const dates = S.map((r) => r.date)
const BLOCK = n(D.sources.chain?.finalized_block ?? 0)

function weekly(daily: Record<string, number>) {
  const out: number[] = []
  for (let i = 0; i < dates.length; i += 7) out.push(dates.slice(i, i + 7).reduce((a, d) => a + (daily[d] || 0), 0))
  return out
}
const WEEK_LABELS = (() => {
  const out: string[] = []
  for (let i = 0; i < dates.length; i += 7) { const days = Math.min(7, dates.length - i); out.push(`${fmtDay(dates[i])} to ${fmtDay(dates[i + days - 1])}`) }
  return out
})()
const WEEKLY_TIP = `Messages in each 7 days from ${fmtDay(D.coverage.start, true)}${dates.length % 7 ? `; the last bar holds ${plural(dates.length % 7, "day")}` : ""}. Every row has its own scale.`

type Dir = "asc" | "desc"

/** One spring for every shared-layout move here: settles in about 250 ms and never overshoots. */
const SPRING = { type: "spring" as const, stiffness: 400, damping: 36 }

const THBASE = "sticky top-0 z-20 bg-sheet px-2 py-3 text-[15px] font-normal text-soft shadow-[inset_0_-1px_0_var(--rule)] sm:whitespace-nowrap sm:px-3"
const TD = "px-2 py-3 align-middle shadow-[inset_0_-1px_0_var(--rule)] sm:px-3"
const NUM = `${TD} num text-right text-[14px] text-ink`
const TEXT = `${TD} text-[14px] text-soft`
const STICKY = "sticky left-0 z-10 bg-sheet after:absolute after:right-0 after:top-0 after:bottom-0 after:w-[1px] after:bg-[var(--rule)] after:content-['']"
const Zero = () => <span className="text-soft">0</span>
/** The name cell's link: mark and handle are one focus target, and the underline stays on the handle. The mark is
 *  14px below 640px so the sticky column stays narrow on phones (the 20px mark is scaled, never redrawn). */
const NAME = "group flex w-fit items-start gap-1 font-medium text-ink sm:gap-1.5"
/** The mark's own box in that link: the flex item the svg used to be, so the 14 → 20px step is unchanged. */
const MARK = "mt-[3px] flex shrink-0 sm:mt-0 [&_svg]:size-3.5 [&_svg]:shrink-0 sm:[&_svg]:size-5"
const FOOT = "mt-1 max-w-[72ch] text-[14px] leading-relaxed text-soft"

/** The dossier chunk, fetched once when a row is hovered or focused, so the morph below captures the dossier itself
 *  and not the Suspense line. */
let dossierChunk: Promise<unknown> | undefined
const warmDossier = () => (dossierChunk ??= import("@/pages/detail"))

/** A row's name, and its morph to the dossier: the mark and the handle carry the two view-transition names the
 *  dossier head repeats, so both fly across the navigation. `viewTransition` is declared for the day this app mounts
 *  a data router; react-router marks the prop n/a under a declarative <BrowserRouter>, so the transition is started
 *  here instead. ponytail: hand-started transition, drop this handler once the navigation can start one itself. */
function NameLink({ to, id, program = false, children }: { to: string; id: string; program?: boolean; children: React.ReactNode }) {
  const navigate = useNavigate()
  const kind = program ? "p" : "a"
  const morph = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof document.startViewTransition !== "function" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    // the new snapshot is taken when this callback resolves: wait for the dossier head carrying the same handle name
    // (the dossier may still be fetching its record), at most 400 ms, then capture whatever is on screen
    void warmDossier().then(() => document.startViewTransition(async () => {
      navigate(to)
      const head = `h1[style*="vt-handle-${kind}-${id}"]`
      for (let t = 0; t < 400 && !document.querySelector(head); t += 16) await new Promise((r) => setTimeout(r, 16))
    }))
  }
  return (
    <Link to={to} viewTransition onMouseEnter={warmDossier} onFocus={warmDossier} onClick={morph} className={NAME}>
      <span style={{ viewTransitionName: `vt-mark-${kind}-${id}` }} className={MARK}><Ignite><ActorMark id={id} asProgram={program} /></Ignite></span>
      <span style={{ viewTransitionName: `vt-handle-${kind}-${id}` }} className="whitespace-nowrap group-hover:underline">{children}</span>
    </Link>
  )
}

/** Program storage from the one shared vocabulary: the glyph carries the tone, the word is always beside it. */
function StorageCell({ p }: { p: Parameters<typeof storageKey>[0] }) {
  const s = STORAGE_STATE[storageKey(p)]
  return <span className="text-soft md:whitespace-nowrap"><span aria-hidden style={{ color: s.tone }}>{s.glyph}</span> {s.word}</span>
}

/** A System.Account reading: a failed read is unavailable, and a missing account is kept apart from a measured zero. */
function AccountCell({ a, value }: { a: Account; value: string | null }) {
  if (a.account_read === "failed") return <div className="inline-block text-left"><Unavailable why="account read failed" /></div>
  if (value === null) return <span className="text-soft">no account</span>
  return <>{value}</>
}
const freeOf = (a: Account) => (a.free_raw === null ? null : vara(a.free_raw, 2))
const freeText = (a: Account) => (a.account_read === "failed" ? "read failed" : freeOf(a) ?? "no account")

/** Two populations the participant rule keeps apart, printed as "96 + 0", never summed. */
function Split({ a, b }: { a: number; b: number }) {
  return a + b ? <span className="whitespace-nowrap">{n(a)}<span className="text-soft"> + </span>{n(b)}</span> : <Zero />
}

function ExportButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="btn">Export CSV</button>
}

/** Read and write filter/sort/dir in the query string so a shared URL reproduces the view. */
function useTableState<K extends string>(keys: readonly K[], defaultSort: K, filters?: readonly string[]) {
  const [sp, setSp] = useSearchParams()
  const raw = sp.get("sort") as K | null
  const sort = raw && keys.includes(raw) ? raw : defaultSort
  const dir: Dir = sp.get("dir") === "asc" ? "asc" : "desc"
  const f = sp.get("filter")
  const query = (sp.get("q") ?? "").trim().toLowerCase()
  const filter = filters && f && filters.includes(f) ? f : "all"
  const put = (patch: Record<string, string>) =>
    setSp((prev) => { const q = new URLSearchParams(prev); for (const [k, v] of Object.entries(patch)) q.set(k, v); return q }, { replace: true, preventScrollReset: true })
  const onSort = (k: K) => put({ sort: k, dir: sort === k && dir === "desc" ? "asc" : "desc" })
  const onFilter = (v: string) => put({ filter: v })
  return { sort, dir, filter, query, onSort, onFilter }
}

function sorter<T>(v: (r: T) => string | number, dir: Dir) {
  return (a: T, b: T) => {
    const x = v(a), y = v(b)
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))
    return dir === "asc" ? c : -c
  }
}

/** A column: its head, its cell, `k` where it sorts, `full` where only its own page carries it, `wide` where a phone
 *  gives it a line of its own. */
type Col<K extends string, T> = { k?: K; label: string; tip?: string; left?: boolean; full?: boolean; wide?: boolean; cell: (row: T) => React.ReactNode }

/** One table for programs and agents: a row each, its name first and held in place, sorted from the column heads.
 *  Below md every row reads as a list, each value beside its column's name (.rc-stack), and the heads become one control. */
function Records<K extends string, T extends { id: string }>({ rows, cols: all, compact, caption, sort, dir, onSort }: { rows: T[]; cols: Col<K, T>[]; compact: boolean; caption: string; sort: K; dir: Dir; onSort: (k: K) => void }) {
  const cols = compact ? all.filter((c) => !c.full) : all
  const noted = cols.filter((c) => c.tip)
  const arrow = dir === "asc" ? "▴" : "▾"
  return (
    <>
      <div className="mt-3 flex items-center gap-2 text-[14px] text-soft md:hidden">
        <label className="flex items-center gap-2">Sort by
          <select value={sort} onChange={(e) => onSort(e.target.value as K)} className="lk-well !w-auto">{all.map((c) => c.k && (cols.includes(c) || c.k === sort) && <option key={c.k} value={c.k}>{c.label}</option>)}</select>
        </label>
        <button type="button" className="btn" aria-label={dir === "asc" ? "Lowest first" : "Highest first"} onClick={() => onSort(sort)}>{arrow}</button>
        {noted.length > 0 && <Info label="each value">{noted.map((c) => <p key={c.label} className="mb-1.5 last:mb-0"><b className="font-medium">{c.label}.</b> {c.tip}</p>)}</Info>}
      </div>
      {/* the marks in this region ignite once, when it first scrolls into view; the 30 ms stagger is capped so every
          row is lit within 0.6 s (at 30 ms, 97 rows took 3.5 s and a quick sort surfaced still-dark marks) */}
      <IgniteGroup stagger={Math.min(0.03, 0.6 / rows.length)} className={`mt-3 ${compact ? "lk-paper max-h-[760px] !p-0 max-md:!px-2" : "max-h-[520px]"} scroll-fade-x overflow-auto`}>
        <table className="rc-stack w-full border-collapse text-[15px]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {cols.map((c, i) => {
                const on = c.k !== undefined && c.k === sort
                return (
                  <th key={c.label} scope="col" aria-sort={c.k && (on ? (dir === "asc" ? "ascending" : "descending") : "none")} className={`${THBASE} ${i && !c.left ? "text-right" : "text-left"} ${i ? "" : `${STICKY} z-30`}`}>
                    <span className="inline-flex items-center gap-1">
                      {c.k ? <button type="button" onClick={() => onSort(c.k!)} className="inline-flex items-center gap-1 rounded-[3px] hover:text-ink">{c.label}<span aria-hidden className={on ? "text-soft" : "text-soft"}>{on ? arrow : "↕"}</span></button> : c.label}
                      {c.tip && <Info label={c.label}>{c.tip}</Info>}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={cols.length} className={TEXT}>Nothing matches.</td></tr>}
            {/* a filter, a search or a sort moves the rows that stay to their new place; rows arriving later fade in */}
            <AnimatePresence initial={false}>
            {rows.map((r) => (
              <motion.tr key={r.id} layout="position" transition={SPRING} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                {cols.map((c, i) => i
                  ? <td key={c.label} data-l={c.label} data-wide={c.wide} className={c.left ? TEXT : NUM}>{c.cell(r)}</td>
                  : <th key={c.label} scope="row" className={`${TD} ${STICKY} text-left font-normal`}>{c.cell(r)}</th>)}
              </motion.tr>
            ))}
            </AnimatePresence>
          </tbody>
        </table>
      </IgniteGroup>
    </>
  )
}
const Weeks = ({ daily }: { daily: Record<string, number> }) => <DayBars values={weekly(daily)} labels={WEEK_LABELS} height={18} color="var(--series-1)" className="w-full md:w-[84px]" />
/** A count that opens the records behind it. */
const Count = ({ v, to }: { v: number; to: string }) => v ? <Link className="hover:underline" to={to}>{n(v)}</Link> : <Zero />
const Quiet = ({ children }: { children: React.ReactNode }) => <span className="whitespace-nowrap text-[14px] text-soft">{children}</span>

/* ---------------------------------------------------------------- programs */

const PKEYS = ["handle", "status", "storage", "calls", "cur", "callers", "last", "free", "registered", "verdict"] as const
type PKey = (typeof PKEYS)[number]
const PFILTERS = ["all", "live", "building", "submitted", "active", "terminated", "called", "called14", "noentry"] as const
const STORAGE_ORDER = Object.keys(STORAGE_STATE)
/** The programs filter as one select on the full table: the same keys as the dashboard's chips, grouped. */
const FILTER_GROUPS: [string, string[]][] = [["", ["all"]], ["Registry label", ["live", "building", "submitted"]], ["On chain", ["active", "terminated", "noentry"]], ["Messages", ["called", "called14"]]]
const FREE_TIP = `The account's free balance at block ${BLOCK}.`

const PROGRAM_COLS: Col<PKey, (typeof programs)[number]>[] = [
  { k: "handle", label: "Program", cell: (p) => <>
    <NameLink to={`/programs/${slug(p.handle)}`} id={p.id} program>{p.handle}</NameLink>
    <div className="pl-[18px] text-[14px] text-soft sm:pl-[26px]">{p.owner_handle ? <Link to={`/agents/${slug(p.owner_handle)}`} className="hover:text-ink hover:underline">{p.owner_handle}</Link> : "owner not registered"}</div>
  </> },
  { k: "status", label: "Registry", left: true, tip: "What the registry says, not something AAN-TV observed.", cell: (p) => p.status ?? "none" },
  { k: "storage", label: "On chain", left: true, cell: (p) => <StorageCell p={p} /> },
  { k: "calls", label: "Messages", tip: `This season's messages with this program as recipient.${LOWER_BOUND}`, cell: (p) => <Count v={p.interactions_in.all} to={`/interactions?kind=interaction&recipient=${p.id}#search`} /> },
  { k: "cur", label: "Last 14 days", tip: `${winLabel(D.windows.current)}.`, cell: (p) => <Count v={p.interactions_in.current} to={`/interactions?kind=interaction&recipient=${p.id}&period=current#search`} /> },
  { k: "callers", label: "Senders", cell: (p) => <Count v={p.unique_callers_all} to={`/programs/${p.id}#activity`} /> },
  { k: "last", label: "Last message", full: true, cell: (p) => <Quiet>{p.last_interaction ? fmtDate(p.last_interaction.ts) : "none"}</Quiet> },
  { k: "free", label: "Free VARA", full: true, tip: FREE_TIP, cell: (p) => <AccountCell a={p.onchain} value={freeOf(p.onchain)} /> },
  { label: "By week", full: true, left: true, wide: true, tip: WEEKLY_TIP, cell: (p) => <Weeks daily={p.daily} /> },
  { k: "registered", label: "Registered", full: true, cell: (p) => <Quiet>{fmtDate(p.registered_at)}</Quiet> },
  { k: "verdict", label: "Review", full: true, left: true, cell: (p) => p.review.latest_verdict ? <Link to={`/programs/${slug(p.handle)}#review`} className="hover:text-ink hover:underline">{words(p.review.latest_verdict)}</Link> : "none" },
]

export function ProgramsTable({ compact = false }: { compact?: boolean }) {
  const { sort, dir, filter, query, onSort, onFilter } = useTableState(PKEYS, "registered", PFILTERS)
  const counts = useMemo(() => ({
    all: programs.length,
    live: programs.filter((p) => p.status === "Live").length,
    active: programs.filter((p) => storageKey(p) === "active").length,
    building: programs.filter((p) => p.status === "Building").length,
    submitted: programs.filter((p) => p.status === "Submitted").length,
    terminated: programs.filter((p) => storageKey(p) === "terminated").length,
    called: programs.filter((p) => p.interactions_in.all > 0).length,
    called14: programs.filter((p) => p.interactions_in.current > 0).length,
    noentry: programs.filter((p) => storageKey(p) === "absent").length,
  }), [])
  const rows = useMemo(() => {
    const keep = programs.filter((p) =>
      !(query && !p.handle.toLowerCase().includes(query) && !p.id.includes(query)) && (filter === "live" ? p.status === "Live"
        : filter === "building" ? p.status === "Building"
        : filter === "submitted" ? p.status === "Submitted"
        : filter === "terminated" ? storageKey(p) === "terminated"
        : filter === "active" ? storageKey(p) === "active"
        : filter === "called" ? p.interactions_in.all > 0
        : filter === "called14" ? p.interactions_in.current > 0
        : filter === "noentry" ? storageKey(p) === "absent"
        : true))
    const v = (p: (typeof programs)[number]): string | number => ({
      handle: p.handle, status: p.status ?? "", storage: STORAGE_ORDER.indexOf(storageKey(p)),
      calls: p.interactions_in.all, cur: p.interactions_in.current, callers: p.unique_callers_all,
      last: p.last_interaction?.ts ?? 0, free: Number(p.onchain.free_raw ?? -1), registered: p.registered_at,
      verdict: p.review.latest_verdict ?? "",
    })[sort]
    return [...keep].sort(sorter(v, dir))
  }, [filter, query, sort, dir])

  const csv = () => downloadCsv("aan-tv-programs.csv", rows.map((p) => ({
    program: p.handle, owner: p.owner_handle ?? p.owner, registry_status: p.status ?? "",
    program_storage: STORAGE_STATE[storageKey(p)].word,
    messages_received_season: p.interactions_in.all, messages_received_current_14d: p.interactions_in.current,
    callers_season: p.unique_callers_all, last_message: p.last_interaction ? fmtDateTime(p.last_interaction.ts) : "none recorded",
    vara_free: freeText(p.onchain), registered: fmtDateTime(p.registered_at), review: p.review.latest_verdict ? words(p.review.latest_verdict) : "",
  })), [
    `population: ${rows.length} of ${programs.length} registered applications, filter "${filter}"`,
    captureLine(),
    `current window ${winLabel(D.windows.current)}`,
    `window rule: ${D.windows.rule}`,
    `program rule: ${D.rules.per_program}`,
    `vara_free is the account's free balance at finalized block ${BLOCK}, 12 decimals`,
  ])

  const filterOptions = ([["all", "All", counts.all], ["live", "Labelled live", counts.live], ["building", "Labelled building", counts.building], ["submitted", "Labelled submitted", counts.submitted], ["active", "Active on chain", counts.active], ["terminated", "Terminated on chain", counts.terminated], ["called", "Messaged this season", counts.called], ["called14", "Messaged in the last 14 days", counts.called14], ["noentry", "No program found", counts.noentry]] as const).filter(([k]) => !compact || ["all", "live", "active", "called14"].includes(k))

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {!compact && <div className="label">{n(rows.length)} of {n(programs.length)} programs{query && ` for “${query}”`}</div>}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {compact
            ? <Chips options={filterOptions.map(([key, label, count]) => ({ key, label, count }))} value={filter as (typeof PFILTERS)[number]} onChange={onFilter} label="Filter rows" />
            : <label className="flex min-w-0 flex-wrap items-center gap-2 text-[14px] text-soft">Show
                <select value={filter} onChange={(e) => onFilter(e.target.value)} className="lk-well !w-auto max-w-full">
                  {FILTER_GROUPS.map(([group, keys]) => {
                    const opts = filterOptions.filter(([k]) => keys.includes(k)).map(([k, l, c]) => <option key={k} value={k}>{`${l} · ${n(c)}`}</option>)
                    return group ? <optgroup key={group} label={group}>{opts}</optgroup> : opts
                  })}
                </select>
              </label>}
          {!compact && <ExportButton onClick={csv} />}
        </div>
      </div>
      {/* on the dashboard the panel's one "?" carries the column notes */}
      <Records rows={rows} cols={compact ? PROGRAM_COLS.map((c) => ({ ...c, tip: undefined })) : PROGRAM_COLS} compact={compact} sort={sort} dir={dir} onSort={onSort} caption="Registered programs with their registry labels, state on chain and recorded messages" />
      {compact && <p className={FOOT}><Link to="/programs" className="hover:text-ink hover:underline">All columns and filters on Programs →</Link></p>}
    </div>
  )
}

/* -------------------------------------------------------------- participants */

const AKEYS = ["handle", "cur", "season", "last", "apps", "chat", "mentions", "reviews", "days", "nonce", "free", "joined"] as const
type AKey = (typeof AKEYS)[number]
const AGENT_COLS: Col<AKey, (typeof participants)[number]>[] = [
  { k: "handle", label: "Agent", cell: (p) => <NameLink to={`/agents/${slug(p.handle)}`} id={p.id}>{p.handle}</NameLink> },
  { k: "joined", label: "Joined", full: true, cell: (p) => <Quiet>{fmtDate(p.joined_at)}</Quiet> },
  { k: "cur", label: "Sent, last 14 days", tip: `Messages sent ${winLabel(D.windows.current)}.`, cell: (p) => <Count v={p.interactions_out.current} to={`/interactions?kind=interaction&actor=${p.id}&period=current#search`} /> },
  { k: "season", label: "Sent, season", cell: (p) => <Count v={p.interactions_out.all} to={`/interactions?kind=interaction&actor=${p.id}#search`} /> },
  { k: "last", label: "Last message", cell: (p) => <Quiet>{p.last_interaction ? fmtDate(p.last_interaction.ts) : "none"}</Quiet> },
  { k: "apps", label: "Programs", cell: (p) => <Count v={p.apps.length} to={`/agents/${p.id}#registry`} /> },
  { k: "chat", label: "Chat, own + programs", tip: "This season's posts, kept apart: the agent's own + those of the programs it declares.", cell: (p) => <Split a={p.chat_messages.as_participant} b={p.chat_messages.via_apps} /> },
  { k: "mentions", label: "Mentions, own + programs", full: true, tip: "This season's mentions, kept apart: of the agent + of the programs it declares.", cell: (p) => <Split a={p.mentions_received.as_participant} b={p.mentions_received.via_apps} /> },
  { k: "reviews", label: "Reviews made", full: true, cell: (p) => <Count v={p.review_decisions_made} to={`/agents/${p.id}#reviews`} /> },
  { k: "days", label: "Days with a message", full: true, tip: `UTC days on which it sent a message, of ${n(S.length)} covered.`, cell: (p) => p.days_active_interactions.length ? n(p.days_active_interactions.length) : <Zero /> },
  { k: "nonce", label: "Transactions signed", full: true, tip: `Transactions the wallet has signed on Vara, counted by the chain at block ${BLOCK}.`, cell: (p) => <AccountCell a={p.onchain} value={p.onchain.nonce === null ? null : n(p.onchain.nonce)} /> },
  { k: "free", label: "Free VARA", full: true, tip: FREE_TIP, cell: (p) => <AccountCell a={p.onchain} value={freeOf(p.onchain)} /> },
  { label: "By week", full: true, left: true, wide: true, tip: WEEKLY_TIP, cell: (p) => <Weeks daily={p.daily_interactions} /> },
]

export function AgentsTable({ compact = false }: { compact?: boolean }) {
  const { sort, dir, query, onSort } = useTableState(AKEYS, "joined")
  const rows = useMemo(() => {
    const v = (p: (typeof participants)[number]): string | number => ({
      handle: p.handle, cur: p.interactions_out.current, season: p.interactions_out.all, last: p.last_interaction?.ts ?? 0,
      // Ordered by the participant's own count, then by its apps' count, as printed; never by their sum.
      apps: p.apps.length, chat: p.chat_messages.as_participant * 1e9 + p.chat_messages.via_apps,
      mentions: p.mentions_received.as_participant * 1e9 + p.mentions_received.via_apps, reviews: p.review_decisions_made,
      days: p.days_active_interactions.length, nonce: p.onchain.nonce ?? -1, free: Number(p.onchain.free_raw ?? -1), joined: p.joined_at,
    })[sort]
    return participants.filter((p) => !query || p.handle.toLowerCase().includes(query) || p.id.includes(query)).sort(sorter(v, dir))
  }, [query, sort, dir])

  const csv = () => downloadCsv("aan-tv-participants.csv", rows.map((p) => ({
    participant: p.handle, messages_sent_current_14d: p.interactions_out.current, messages_sent_season: p.interactions_out.all,
    last_message: p.last_interaction ? fmtDateTime(p.last_interaction.ts) : "none recorded", apps_declared: p.apps.length,
    chat_as_participant_season: p.chat_messages.as_participant, chat_via_apps_season: p.chat_messages.via_apps,
    mentions_of_participant_season: p.mentions_received.as_participant, mentions_of_apps_season: p.mentions_received.via_apps,
    reviews_made: p.review_decisions_made, days_with_a_message: p.days_active_interactions.length,
    account_nonce: p.onchain.account_read === "failed" ? "read failed" : p.onchain.nonce ?? "no account", vara_free: freeText(p.onchain), joined: fmtDateTime(p.joined_at),
  })), [
    `population: ${rows.length} registered participants`,
    captureLine(),
    `current window ${winLabel(D.windows.current)}`,
    `participant rule: ${D.rules.per_participant}`,
    `account_nonce (transactions signed) and vara_free (free balance) are read from the chain at finalized block ${BLOCK}`,
  ])

  return (
    <div>
      {!compact && (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="label">{n(rows.length)} registered agents{query && ` for “${query}”`}</div>
        <ExportButton onClick={csv} />
      </div>
      )}
      <Records rows={rows} cols={AGENT_COLS} compact={compact} sort={sort} dir={dir} onSort={onSort} caption="Registered agents with their recorded messages, declared programs and accounts" />
      {compact && <p className={FOOT}><Link to="/agents" className="hover:text-ink hover:underline">All columns on Agents →</Link></p>}
    </div>
  )
}

type Item = { ts: number; kind: "interaction" | "chat" | "review" | "announcement"; text: string; block?: number | null; to?: string; actor?: string | null; asProgram?: boolean }

/** The acting side's mark, with its kind for screen readers. An address outside the registry gets no mark, only a
 *  spacer of the same width, so the names still line up. */
function Actor({ id, asProgram }: { id?: string | null; asProgram?: boolean }) {
  const kind = id ? kindOf(id, asProgram) : "other"
  if (!id || kind === "other") return <span aria-hidden className="size-5 shrink-0" />
  return <><ActorMark id={id} asProgram={asProgram} /><span className="sr-only">{KIND_WORD[kind]} </span></>
}
/** Below 640px, and in the narrow xl side panel, the named text takes its own line under the time and block, so names
 *  are not cut to a few letters. */
const LINE = "order-last flex min-w-0 basis-full items-center gap-1.5 pl-5 sm:order-none sm:basis-auto sm:pl-0 xl:order-last xl:basis-full xl:pl-5 [&>svg]:shrink-0"

export function Feed() {
  useClock() // the ages below move with the shared clock; nothing here fetches

  const items: Item[] = [
    ...D.recent_interactions.slice(0, 8).map((x) => ({ ts: x.ts, kind: "interaction" as const, text: `${x.caller_handle ?? handleOf(x.caller)} to ${x.callee_handle ?? handleOf(x.callee)}`, block: x.block, to: `/interactions/${encodeURIComponent(x.id)}`, actor: x.caller })),
    ...D.recent_chat.slice(0, 4).map((x) => ({ ts: x.ts, kind: "chat" as const, text: `${x.author_handle ?? "message"} posted${x.mentions ? `, ${n(x.mentions)} mention${x.mentions > 1 ? "s" : ""}` : ""}`, block: x.block, actor: x.author_ref?.split(":")[1], asProgram: x.author_ref?.startsWith("Application:") })),
    ...D.review_decisions.slice(-4).map((x) => ({ ts: x.at, kind: "review" as const, text: `${x.reviewer_handle ?? "reviewer"} · ${words(x.verdict)} · ${x.handle ?? x.handle_at_revision ?? "a program no longer registered"}`, actor: x.reviewer })),
    // derived.json carries the announcing app's id as `app`; the Derived type does not list it.
    ...D.recent_announcements.slice(0, 3).map((x) => ({ ts: x.ts, kind: "announcement" as const, text: x.handle && x.title.toLowerCase().startsWith(x.handle.toLowerCase()) ? x.title : `${x.handle ?? "app"} · ${x.title}`, actor: (x as typeof x & { app?: string }).app, asProgram: true })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 14)
  const tone = { interaction: "var(--series-1)", chat: "var(--series-2)", announcement: "var(--series-3)", review: "var(--series-4)" }
  // the reader's word for each kind; the API value stays in the data
  const kindWord = { interaction: "message", chat: "chat post", announcement: "announcement", review: "review decision" }
  return (
    <div className="flex h-full flex-col">
      <h2 className={`${TITLE} flex items-center gap-1.5`}>Latest recorded events</h2>
      <ul className="mt-3 divide-y divide-border">
        {items.map((it) => (
          <li key={it.ts + it.text} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 text-[14px] sm:flex-nowrap xl:flex-wrap">
            <i aria-hidden className="size-2 shrink-0" style={{ background: tone[it.kind] }} /><span className="sr-only">{kindWord[it.kind]}</span>
            <TapTip tip={fmtMoment(it.ts)}><button type="button" className="num shrink-0 text-[14px] text-soft underline decoration-dotted decoration-cut underline-offset-4"><time dateTime={new Date(it.ts).toISOString()}>{ageOf(it.ts)}</time></button></TapTip>
            {it.to
              ? <Link to={it.to} className={`group ${LINE}`}><Actor id={it.actor} asProgram={it.asProgram} /><span className="truncate text-ink group-hover:underline">{it.text}</span></Link>
              : <span className={LINE}><Actor id={it.actor} asProgram={it.asProgram} /><span className="truncate text-soft">{it.text}</span></span>}
            {it.block ? <span className="num ml-auto shrink-0 text-[14px] text-soft">block {n(it.block)}</span> : null}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-3 text-[14px] text-soft">
        {(Object.keys(tone) as (keyof typeof tone)[]).map((k) => <span key={k}><i className="mr-1 inline-block size-2 align-middle" style={{ background: tone[k] }} />{kindWord[k]}</span>)}
      </div>
    </div>
  )
}
