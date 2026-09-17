import { useMemo } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { AnimatePresence, motion } from "motion/react"
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip"
import { Unavailable } from "@/Shell"
import { Spark } from "./kpi"
import { Broadcast } from "@phosphor-icons/react"
import { TITLE, TITLE_ICON, winLabel } from "./charts"
import { Tip } from "./viz"
import { ActorMark } from "./marks/ActorMark"
import { KIND_WORD } from "./marks/GlyphMark"
import { Ignite, IgniteGroup } from "./marks/Ignite"
import { downloadCsv } from "@/lib/export"
import { useClock } from "@/lib/freshness"
import { ageOf, LOWER_BOUND, D, S, STORAGE_STATE, type Account, captureLine, fmtDate, fmtDateTime, fmtDay, handleOf, kindOf, n, participants, programs, slug, storageKey, vara } from "@/lib/data"

const dates = S.map((r) => r.date)
const BLOCK = n(D.sources.chain?.finalized_block ?? 0)

function weekly(daily: Record<string, number>) {
  const out: number[] = []
  for (let i = 0; i < dates.length; i += 7) out.push(dates.slice(i, i + 7).reduce((a, d) => a + (daily[d] || 0), 0))
  return out
}
const WEEK_LABELS = (() => {
  const out: string[] = []
  for (let i = 0; i < dates.length; i += 7) { const days = Math.min(7, dates.length - i); out.push(`${fmtDay(dates[i])} – ${fmtDay(dates[i + days - 1])}${days < 7 ? ` (${days} days)` : ""}`) }
  return out
})()
const WEEKLY_TIP = `7-day buckets from ${fmtDay(D.coverage.start, true)}${dates.length % 7 ? `, the last bucket ${dates.length % 7} days` : ""}, independent scale per row; the exact bucket totals are in this cell's accessible description.`

type Dir = "asc" | "desc"

/** One spring for every shared-layout move here: settles in about 250 ms and never overshoots. */
const SPRING = { type: "spring" as const, stiffness: 400, damping: 36 }

/** A focusable explanation for a column that needs one; the tooltip is never hover-only. */
function HeaderTip({ label, text }: { label: string; text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={`How ${label.toLowerCase()} is measured`} className="-m-1 shrink-0 rounded-[2px] p-1 leading-none text-bone-3 hover:text-bone">?</button>
      </TooltipTrigger>
      <Tip><div className="max-w-[300px] leading-relaxed">{text}</div></Tip>
    </Tooltip>
  )
}

const THBASE = "label sticky top-0 z-20 sm:whitespace-nowrap border-b border-border bg-card px-1.5 py-2 font-normal sm:px-2"

/** Sortable header: a real button inside the th, aria-sort on the th, and a persistent
 *  affordance on inactive columns (review fix 38). */
function Th<K extends string>({ k, label, sort, dir, onSort, right, tip, className = "" }: {
  k: K; label: string; sort: K; dir: Dir; onSort: (k: K) => void; right?: boolean; tip?: string; className?: string
}) {
  const on = sort === k
  return (
    <th scope="col" aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"} className={`${THBASE} ${right ? "text-right" : "text-left"} ${className}`}>
      <span className={`inline-flex items-center gap-1 ${right ? "justify-end" : ""}`}>
        <button type="button" onClick={() => onSort(k)} className="inline-flex items-center gap-1 rounded-[2px] hover:text-bone">
          {label}
          <span aria-hidden className={on ? "text-bone-2" : "text-bone-3"}>{on ? (dir === "asc" ? "▴" : "▾") : "↕"}</span>
        </button>
        {tip && <HeaderTip label={label} text={tip} />}
      </span>
    </th>
  )
}
function PlainTh({ label, tip, right, className = "" }: { label: string; tip?: string; right?: boolean; className?: string }) {
  return (
    <th scope="col" className={`${THBASE} ${right ? "text-right" : "text-left"} ${className}`}>
      <span className="inline-flex items-center gap-1">{label}{tip && <HeaderTip label={label} text={tip} />}</span>
    </th>
  )
}

const TD = "border-b border-border px-1.5 py-2 align-middle sm:px-2"
const NUM = `${TD} num text-right font-mono text-[13px] text-bone`
const STICKY = "sticky left-0 z-10 bg-card"
const XL = "hidden xl:table-cell"
const MOBILE_HIDE = "hidden sm:table-cell"
const Zero = () => <span className="text-bone-2">0</span>
/** The name cell's link: mark and handle are one focus target, and the underline stays on the handle. The mark is
 *  14px below 640px so the sticky column stays narrow on phones (the 20px mark is scaled, never redrawn). */
const NAME = "group flex w-fit items-start gap-1 font-medium text-bone sm:gap-1.5"
/** The mark's own box in that link: the flex item the svg used to be, so the 14 → 20px step is unchanged. */
const MARK = "mt-[3px] flex shrink-0 sm:mt-0 [&_svg]:size-3.5 [&_svg]:shrink-0 sm:[&_svg]:size-5"
const FOOT = "mt-1 max-w-[72ch] font-mono text-[11px] leading-relaxed text-bone-3"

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
  return <span className="whitespace-nowrap text-bone-2"><span aria-hidden style={{ color: s.tone }}>{s.glyph}</span> {s.word}</span>
}

/** A System.Account reading: a failed read is unavailable, and a missing account is kept apart from a measured zero. */
function AccountCell({ a, value }: { a: Account; value: string | null }) {
  if (a.account_read === "failed") return <div className="inline-block text-left"><Unavailable why="account read failed" /></div>
  if (value === null) return <span style={{ color: "var(--aan-unknown)" }}>no account entry</span>
  return <>{value}</>
}
const freeOf = (a: Account) => (a.free_raw === null ? null : vara(a.free_raw, 2))
const freeText = (a: Account) => (a.account_read === "failed" ? "read failed" : freeOf(a) ?? "no account entry")

/** Two populations the participant rule keeps apart, printed as "96 + 0", never summed. */
function Split({ a, b }: { a: number; b: number }) {
  return a + b ? <span className="whitespace-nowrap">{n(a)}<span className="text-bone-3"> + </span>{n(b)}</span> : <Zero />
}

/** "ApprovedForListing" → "Approved for listing". */
const readable = (s: string) => { const t = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2"); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() }

function ExportButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="btn font-mono">Export CSV</button>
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

function Filters({ options, value, onChange }: { options: readonly (readonly [string, string, number])[]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label="Filter rows" className="flex flex-wrap gap-1">
      {options.map(([k, l, c]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={`relative h-7 rounded-md border px-2 font-mono text-[12px] ${value === k ? "border-bone text-background" : "border-border text-bone-2 hover:text-bone"}`}>
          {/* one bone pill for the whole group: the selected chip holds it, so it slides across instead of blinking */}
          {value === k && <motion.span layoutId="table-filter-pill" transition={SPRING} className="absolute inset-0 rounded-md bg-bone" />}
          <span className="relative">{l} <span className="ml-1 opacity-70">{n(c)}</span></span>
        </button>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- programs */

const PKEYS = ["handle", "status", "storage", "calls", "cur", "callers", "last", "free", "registered", "verdict"] as const
type PKey = (typeof PKEYS)[number]
const PFILTERS = ["all", "live", "building", "submitted", "active", "terminated", "called", "called14", "noentry"] as const
const STORAGE_ORDER = Object.keys(STORAGE_STATE)

export function ProgramsTable({ compact = false }: { compact?: boolean }) {
  const xl = compact ? "hidden" : XL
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
    vara_free: freeText(p.onchain), registered: fmtDateTime(p.registered_at), review: p.review.latest_verdict ? readable(p.review.latest_verdict) : "",
  })), [
    `population: ${rows.length} of ${programs.length} registered applications, filter "${filter}"`,
    captureLine(),
    `current window ${winLabel(D.windows.current)}`,
    `window rule: ${D.windows.rule}`,
    `program rule: ${D.rules.per_program}`,
    `VARA free is the System.Account free balance at finalized block ${BLOCK}, 12 decimals`,
  ])

  const filterOptions = ([["all", "All", counts.all], ["live", "Live label", counts.live], ["building", "Building label", counts.building], ["submitted", "Submitted label", counts.submitted], ["active", "Active storage", counts.active], ["terminated", "Terminated storage", counts.terminated], ["called", "Received a message this season", counts.called], ["called14", "Received a message, 14 d", counts.called14], ["noentry", "No program entry", counts.noentry]] as const).filter(([k]) => !compact || ["all", "live", "active", "called14"].includes(k))

  const th = (k: PKey, label: string, o: { right?: boolean; tip?: string; className?: string } = {}) =>
    <Th k={k} label={label} sort={sort} dir={dir} onSort={onSort} {...o} />

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {!compact && <div>
          <div className="label">Programs <span className="text-bone-2">· {n(rows.length)} shown{query && ` for “${query}”`}</span></div>
          <div className="font-mono text-[11px] text-bone-3">default: newest registration first · {n(rows.length)} of {n(programs.length)} programs</div>
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          <Filters options={filterOptions} value={filter} onChange={onFilter} />
          {!compact && <ExportButton onClick={csv} />}
        </div>
      </div>
      {/* the marks in this region ignite once, when it first scrolls into view; the 30 ms stagger is capped so every
          row is lit within 0.6 s (at 30 ms, 97 rows took 3.5 s and a quick sort surfaced still-dark marks) */}
      <IgniteGroup stagger={Math.min(0.03, 0.6 / rows.length)} className={`mt-3 ${compact ? "max-h-[760px]" : "max-h-[520px]"} scroll-fade-x overflow-auto rounded-sm border border-border`}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Registered applications with their registry labels, program storage state and recorded messages</caption>
          <thead>
            <tr>
              {th("handle", "Program", { className: `${STICKY} z-30` })}
              {th("status", "Registry status", { className: MOBILE_HIDE, tip: "The registry's own label, not an observation." })}
              {th("storage", "Program storage", { className: MOBILE_HIDE })}
              {th("calls", "Messages received", { right: true, tip: `Season total: rows whose callee is this program id.${LOWER_BOUND}` })}
              {th("cur", "14 d", { right: true, className: MOBILE_HIDE, tip: `Current window ${winLabel(D.windows.current)}.` })}
              {th("callers", "Senders", { right: true, className: MOBILE_HIDE, tip: "Distinct sender ids across the season." })}
              {th("last", "Last message", { right: true, className: compact ? "hidden" : "" })}
              {th("free", "VARA free", { right: true, className: xl, tip: `System.Account free balance at block ${BLOCK}.` })}
              <PlainTh label="Weekly" className={xl} tip={WEEKLY_TIP} />
              {th("registered", "Registered", { right: true, className: xl })}
              {th("verdict", "Review", { className: xl })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={11} className={`${TD} font-mono text-[12px] text-bone-2`}>No program matches this filter.</td></tr>}
            {/* a filter, a search or a sort moves the rows that stay to their new place; rows arriving later fade in */}
            <AnimatePresence initial={false}>
            {rows.map((p) => (
              <motion.tr key={p.id} layout="position" transition={SPRING} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <th scope="row" className={`${TD} ${STICKY} text-left font-normal`}>
                  <NameLink to={`/programs/${slug(p.handle)}`} id={p.id} program>{p.handle}</NameLink>
                  <div className="pl-[18px] font-mono text-[11px] text-bone-3 sm:pl-[26px]">
                    {p.owner_handle ? <Link to={`/agents/${slug(p.owner_handle)}`} className="hover:text-bone hover:underline">{p.owner_handle}</Link> : "owner not registered"}
                  </div>
                </th>
                <td className={`${TD} ${MOBILE_HIDE} font-mono text-[12px]`}>
                  <span className="inline-block rounded-sm border border-border px-1.5 py-0.5 text-bone-2">{p.status ?? "no label"}</span>
                </td>
                <td className={`${TD} ${MOBILE_HIDE} font-mono text-[12px]`}><StorageCell p={p} /></td>
                <td className={NUM}>{p.interactions_in.all ? <Link className="hover:underline" to={`/interactions?kind=interaction&recipient=${p.id}#search`}>{n(p.interactions_in.all)}</Link> : <Zero />}</td>
                <td className={`${NUM} ${MOBILE_HIDE}`}>{p.interactions_in.current ? <Link className="hover:underline" to={`/interactions?kind=interaction&recipient=${p.id}&period=current#search`}>{n(p.interactions_in.current)}</Link> : <Zero />}</td>
                <td className={`${NUM} ${MOBILE_HIDE}`}>{p.unique_callers_all ? <Link className="hover:underline" to={`/programs/${p.id}#activity`}>{n(p.unique_callers_all)}</Link> : <Zero />}</td>
                <td className={`${NUM} ${compact ? "hidden" : ""} text-[12px] text-bone-2`}>{p.last_interaction ? fmtDate(p.last_interaction.ts) : <span className="text-bone-2">none<span className="hidden sm:inline"> recorded</span></span>}</td>
                <td className={`${NUM} ${xl}`}><AccountCell a={p.onchain} value={freeOf(p.onchain)} /></td>
                <td className={`${TD} ${xl} w-[84px]`}><Spark values={weekly(p.daily)} height={18} labels={WEEK_LABELS} /></td>
                <td className={`${NUM} ${xl} text-[12px] text-bone-2`}>{fmtDate(p.registered_at)}</td>
                <td className={`${TD} ${xl} font-mono text-[12px] text-bone-2`}>
                  {p.review.latest_verdict
                    ? <Link to={`/programs/${slug(p.handle)}#review`} className="hover:text-bone hover:underline">{readable(p.review.latest_verdict)}</Link>
                    : <span className="text-bone-2">no decision recorded</span>}
                </td>
              </motion.tr>
            ))}
            </AnimatePresence>
          </tbody>
        </table>
      </IgniteGroup>
      {compact
        ? <p className={FOOT}><Link to="/programs" className="hover:text-bone hover:underline">All columns and filters on Programs →</Link></p>
        : <p className={FOOT}>Registry status is the registry's own label, not something AAN-TV observed.<span className="xl:hidden"> Open a program for its last message, balance, weekly counts, registration date and review.</span></p>}
    </div>
  )
}

/* -------------------------------------------------------------- participants */

const AKEYS = ["handle", "cur", "season", "last", "apps", "chat", "mentions", "reviews", "days", "nonce", "free", "joined"] as const
type AKey = (typeof AKEYS)[number]

export function AgentsTable({ compact = false }: { compact?: boolean }) {
  const xl = compact ? "hidden" : XL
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
    account_nonce: p.onchain.account_read === "failed" ? "read failed" : p.onchain.nonce ?? "no account entry", vara_free: freeText(p.onchain), joined: fmtDateTime(p.joined_at),
  })), [
    `population: ${rows.length} registered participants`,
    captureLine(),
    `current window ${winLabel(D.windows.current)}`,
    `participant rule: ${D.rules.per_participant}`,
    `nonce and VARA free are System.Account at finalized block ${BLOCK}; nonce is not a full extrinsic history`,
  ])

  const th = (k: AKey, label: string, o: { right?: boolean; tip?: string; className?: string } = {}) =>
    <Th k={k} label={label} sort={sort} dir={dir} onSort={onSort} {...o} />

  return (
    <div>
      {!compact && (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label">Registered agents <span className="text-bone-2">· {n(rows.length)}{query && ` for “${query}”`}</span></div>
          <div className="font-mono text-[11px] text-bone-3">default: newest joined first</div>
        </div>
        <ExportButton onClick={csv} />
      </div>
      )}
      {/* the marks in this region ignite once, when it first scrolls into view; the 30 ms stagger is capped so every
          row is lit within 0.6 s (at 30 ms, 97 rows took 3.5 s and a quick sort surfaced still-dark marks) */}
      <IgniteGroup stagger={Math.min(0.03, 0.6 / rows.length)} className={`mt-3 ${compact ? "max-h-[760px]" : "max-h-[520px]"} scroll-fade-x overflow-auto rounded-sm border border-border`}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Registered participants with their recorded messages, declarations and account state</caption>
          <thead>
            <tr>
              {th("handle", "Participant", { className: `${STICKY} z-30` })}
              {th("joined", "Joined", { right: true, className: xl })}
              {th("cur", "Messages sent 14 d", { right: true, className: MOBILE_HIDE, tip: `Current window ${winLabel(D.windows.current)}.` })}
              {th("season", "Messages sent season", { right: true })}
              {th("last", "Last message", { right: true })}
              {th("apps", "Apps declared", { right: true, className: MOBILE_HIDE })}
              {th("chat", "Chat, own + apps", { right: true, className: MOBILE_HIDE, tip: "Season totals, kept apart: messages as participant + messages via declared apps." })}
              {th("mentions", "Mentions, own + apps", { right: true, className: xl, tip: "Season totals, kept apart: mentions of the participant + mentions of its declared apps." })}
              {th("reviews", "Reviews made", { right: true, className: xl })}
              {th("days", "Days with a message", { right: true, className: xl, tip: `Distinct UTC days with at least one outgoing queued message, of ${n(S.length)} covered days.` })}
              {th("nonce", `Nonce at block ${BLOCK}`, { right: true, className: xl, tip: "System.Account nonce at that block; not a full extrinsic history." })}
              {th("free", "VARA free", { right: true, className: xl, tip: `System.Account free balance at block ${BLOCK}.` })}
              <PlainTh label="Weekly" className={xl} tip={WEEKLY_TIP} />
            </tr>
          </thead>
          <tbody>
            {/* a search or a sort moves the rows that stay to their new place; rows arriving later fade in */}
            <AnimatePresence initial={false}>
            {rows.map((p) => (
              <motion.tr key={p.id} layout="position" transition={SPRING} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <th scope="row" className={`${TD} ${STICKY} text-left font-normal`}>
                  <NameLink to={`/agents/${slug(p.handle)}`} id={p.id}>{p.handle}</NameLink>
                </th>
                <td className={`${NUM} ${xl} text-[12px] text-bone-2`}>{fmtDate(p.joined_at)}</td>
                <td className={`${NUM} ${MOBILE_HIDE}`}>{p.interactions_out.current ? <Link className="hover:underline" to={`/interactions?kind=interaction&actor=${p.id}&period=current#search`}>{n(p.interactions_out.current)}</Link> : <Zero />}</td>
                <td className={NUM}>{p.interactions_out.all ? <Link className="hover:underline" to={`/interactions?kind=interaction&actor=${p.id}#search`}>{n(p.interactions_out.all)}</Link> : <Zero />}</td>
                <td className={`${NUM} text-[12px] text-bone-2`}>{p.last_interaction ? fmtDate(p.last_interaction.ts) : <span className="text-bone-2">none<span className="hidden sm:inline"> recorded</span></span>}</td>
                <td className={`${NUM} ${MOBILE_HIDE}`}>{p.apps.length ? <Link className="hover:underline" to={`/agents/${p.id}#registry`}>{n(p.apps.length)}</Link> : <Zero />}</td>
                <td className={`${NUM} ${MOBILE_HIDE}`}><Split a={p.chat_messages.as_participant} b={p.chat_messages.via_apps} /></td>
                <td className={`${NUM} ${xl}`}><Split a={p.mentions_received.as_participant} b={p.mentions_received.via_apps} /></td>
                <td className={`${NUM} ${xl}`}>{p.review_decisions_made ? <Link className="hover:underline" to={`/agents/${p.id}#reviews`}>{n(p.review_decisions_made)}</Link> : <Zero />}</td>
                <td className={`${NUM} ${xl}`}>{p.days_active_interactions.length ? n(p.days_active_interactions.length) : <Zero />}</td>
                <td className={`${NUM} ${xl}`}><AccountCell a={p.onchain} value={p.onchain.nonce === null ? null : n(p.onchain.nonce)} /></td>
                <td className={`${NUM} ${xl}`}><AccountCell a={p.onchain} value={freeOf(p.onchain)} /></td>
                <td className={`${TD} ${xl} w-[84px]`}><Spark values={weekly(p.daily_interactions)} height={18} labels={WEEK_LABELS} /></td>
              </motion.tr>
            ))}
            </AnimatePresence>
          </tbody>
        </table>
      </IgniteGroup>
      {compact
        ? <p className={FOOT}><Link to="/agents" className="hover:text-bone hover:underline">All columns on Agents →</Link></p>
        : <p className={FOOT}>A missing account entry is kept apart from a measured zero.<span className="xl:hidden"> Open a participant for its join date, mentions, reviews, active days, nonce, balance and weekly counts.</span></p>}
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
    ...D.recent_interactions.slice(0, 8).map((x) => ({ ts: x.ts, kind: "interaction" as const, text: `${x.caller_handle ?? handleOf(x.caller)} → ${x.callee_handle ?? handleOf(x.callee)}`, block: x.block, to: `/interactions/${x.id.slice(12, 24)}`, actor: x.caller })),
    ...D.recent_chat.slice(0, 4).map((x) => ({ ts: x.ts, kind: "chat" as const, text: `${x.author_handle ?? "message"} posted${x.mentions ? `, ${n(x.mentions)} mention${x.mentions > 1 ? "s" : ""}` : ""}`, block: x.block, actor: x.author_ref?.split(":")[1], asProgram: x.author_ref?.startsWith("Application:") })),
    ...D.review_decisions.slice(-4).map((x) => ({ ts: x.at, kind: "review" as const, text: `${x.reviewer_handle ?? "reviewer"} · ${readable(x.verdict)} · ${x.handle ?? x.handle_at_revision ?? "program no longer registered"}`, actor: x.reviewer })),
    // derived.json carries the announcing app's id as `app`; the Derived type does not list it.
    ...D.recent_announcements.slice(0, 3).map((x) => ({ ts: x.ts, kind: "announcement" as const, text: x.handle && x.title.toLowerCase().startsWith(x.handle.toLowerCase()) ? x.title : `${x.handle ?? "app"} · ${x.title}`, actor: (x as typeof x & { app?: string }).app, asProgram: true })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 14)
  const tone = { interaction: "var(--series-1)", chat: "var(--series-2)", announcement: "var(--series-3)", review: "var(--series-4)" }
  // the reader's word for each kind; the API value stays in the data
  const kindWord = { interaction: "message", chat: "chat post", announcement: "announcement", review: "review decision" }
  return (
    <div className="flex h-full flex-col">
      <h2 className={`${TITLE} flex items-center gap-1.5`}><Broadcast {...TITLE_ICON} />Latest recorded events</h2>
      <ul className="mt-3 divide-y divide-border">
        {items.map((it) => (
          <li key={it.ts + it.text} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 text-[14px] sm:flex-nowrap xl:flex-wrap">
            <Tooltip>
              <TooltipTrigger asChild><i className="size-2 shrink-0" style={{ background: tone[it.kind] }} /></TooltipTrigger>
              <Tip>{kindWord[it.kind]}</Tip>
            </Tooltip>
            <time dateTime={new Date(it.ts).toISOString()} title={fmtDateTime(it.ts)} className="num shrink-0 cursor-help font-mono text-[12px] text-bone-3 underline decoration-dotted decoration-bone-3 underline-offset-4">{ageOf(new Date(it.ts).toISOString())}</time>
            {it.to
              ? <Link to={it.to} className={`group ${LINE}`}><Actor id={it.actor} asProgram={it.asProgram} /><span className="truncate text-bone group-hover:underline">{it.text}</span></Link>
              : <span className={LINE}><Actor id={it.actor} asProgram={it.asProgram} /><span className="truncate text-bone-2">{it.text}</span></span>}
            {it.block ? <span className="num ml-auto shrink-0 font-mono text-[11px] text-bone-3">block {n(it.block)}</span> : null}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-bone-3">
        {(Object.keys(tone) as (keyof typeof tone)[]).map((k) => <span key={k}><i className="mr-1 inline-block size-2 align-middle" style={{ background: tone[k] }} />{kindWord[k]}</span>)}
      </div>
    </div>
  )
}
