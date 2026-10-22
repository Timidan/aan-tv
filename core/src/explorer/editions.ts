import type Database from 'better-sqlite3';
import { daySummary } from './day-summary.js';

export const EDITION_METHOD = 'edition-1';
type Capture = { id: string; captured_at: string; derived_json: string };
type Account = { free_raw: string | null; reserved_raw: string | null; frozen_raw: string | null; nonce: number | null; account_read: 'ok' | 'absent' | 'failed' };
type EditionSnapshot = {
  capture: { boundary: string }; coverage: { start: string; end: string };
  totals: { interactions_all: number; chat_messages_all: number; last_interaction_ts?: number; registered_applications: number };
  window_totals: { current: { interactions: number }; previous: { interactions: number } };
  sources: { chain: { finalized_block: number } };
  series_daily: { date: string; partial: boolean; interactions: number; distinct_callers: number; chat_messages: number; announcements: number; review_decisions: number }[];
  programs: Record<string, { handle: string; registered_at: number; onchain: Account & { program: string | null; program_read: Account['account_read'] } }>;
  participants: Record<string, { handle: string; joined_at: number; onchain: Account }>;
  review_decisions: { at: number; program: string; handle: string | null; verdict: string; old: string; new: string }[];
  recent_announcements: { ts: number; title: string; handle: string | null; kind: string }[];
  cross_checks: { app_integrations_in: { mismatches: { id: string; handle: string | null; ours: number; upstream: number }[] } };
};
export type EditionLine = { title: string; detail: string; id?: string; program?: boolean; href?: string };
export type Edition = {
  schema_version: 1; method: string; capture_id: string; number: number; captured_at: string; generated_at: string;
  day: string; title: string; lede: string; predecessor: { capture_id: string; captured_at: string } | null;
  hours: number[] | null;
  on_day: { quiet: boolean; recipients: { id: string; handle: string; messages: number }[]; announcements: EditionLine[]; reviews: EditionLine[]; registrations: EditionLine[] };
  since: null | { quiet: boolean; range: string; stats: { label: string; value: number; href: string }[]; programs: EditionLine[]; wallets: EditionLine[]; reviews: EditionLine[]; announcements: EditionLine[]; accounts: EditionLine[]; counts: EditionLine[]; footer: string };
  state: { coverage_start: string; coverage_end: string; finalized_block: number };
};

// Wording and formatting moved from Editions.tsx/data.ts; bump the method for future wording changes.
const n = (x: number | string) => Math.round(Number(x)).toLocaleString("en-US").replace(/,/g, "\u00a0")
/** "1 message", "2 messages": a count and its word, through n(). */
const plural = (v: number, word: string) => `${n(v)} ${word}${v === 1 ? "" : "s"}`
const vara = (raw: string | number | null | undefined, dec = 0) => {
  if (raw === null || raw === undefined) return "unavailable"
  let big: bigint
  try { big = BigInt(String(raw)) } catch { big = BigInt(Math.round(Number(raw))) }
  const v = Number(big / 1000000n) / 1e6
  return v.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec }).replace(/,/g, "\u00a0")
}
/** Registry words are never shown raw: "ApprovedForListing" reads as "Approved for listing". */
const words = (s: string | null | undefined) => {
  if (!s) return null
  const t = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`
const fmtDay = (date: string, withYear = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(withYear ? { year: "numeric" } : {}) })
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })
const stamp = (iso: string) => `${fmtDay(iso.slice(0, 10), true)} ${iso.slice(11, 16)} UTC`
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const COORD = "0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663"
type StorageKey = "active" | "terminated" | "exited" | "unknown" | "absent" | "failed"
const storageKey = (p: { onchain: { program: string | null; program_read: Account['account_read'] } }): StorageKey =>
  p.onchain.program_read === "failed" ? "failed" : p.onchain.program_read === "absent" ? "absent" : p.onchain.program === "Active" ? "active" : p.onchain.program === "Terminated" ? "terminated" : p.onchain.program === "Exited" ? "exited" : "unknown"
const DAY_MS = 86400000
const big = (v: string | null | undefined) => { try { return BigInt(v ?? "0") } catch { return 0n } }
const signed = (d: bigint) => `${d < 0n ? "−" : "+"}${vara((d < 0n ? -d : d).toString(), 2)}`
type Held = Record<string, { handle: string; onchain: Account }>
type AccountMove = { id: string; handle: string; program: boolean; free: bigint; reserved: bigint; frozen: bigint; nonce: number }
function accountMoves(now: Held, before: Held, program: boolean) {
  const moves: AccountMove[] = []
  let compared = 0, unread = 0
  for (const [id, x] of Object.entries(now)) {
    const was = before[id]
    if (!was) continue // registered since; listed above as a registration
    if (x.onchain.account_read !== "ok" || was.onchain.account_read !== "ok") { unread++; continue }
    compared++
    const m = { id, handle: x.handle, program, free: big(x.onchain.free_raw) - big(was.onchain.free_raw), reserved: big(x.onchain.reserved_raw) - big(was.onchain.reserved_raw), frozen: big(x.onchain.frozen_raw) - big(was.onchain.frozen_raw), nonce: (x.onchain.nonce ?? 0) - (was.onchain.nonce ?? 0) }
    if (m.free !== 0n || m.reserved !== 0n || m.frozen !== 0n || m.nonce !== 0) moves.push(m)
  }
  return { moves: moves.sort((a, b) => a.handle.localeCompare(b.handle)), compared, unread }
}
type Mismatch = EditionSnapshot["cross_checks"]["app_integrations_in"]["mismatches"][number]
/** Our count against the indexer's own, per program: which disagreements are new, which moved, which are gone. */
function disagreementMoves(now: Mismatch[], before: Mismatch[]) {
  const was = new Map(before.map((m) => [m.id, m]))
  const is = new Set(now.map((m) => m.id))
  return {
    total: now.length,
    fresh: now.filter((m) => !was.has(m.id)),
    moved: now.filter((m) => { const w = was.get(m.id); return !!w && (w.ours !== m.ours || w.upstream !== m.upstream) }).map((m) => ({ ...m, was: was.get(m.id)! })),
    resolved: before.filter((m) => !is.has(m.id)),
  }
}

export function buildEdition(db: Database.Database, capture: Capture, previous: Capture | null, number: number, generatedAt = new Date().toISOString()): Edition {
  const D = JSON.parse(capture.derived_json) as EditionSnapshot, T = D.totals, S = D.series_daily;
  const programs = Object.entries(D.programs).map(([id, p]) => ({ id, ...p }));
  const participants = Object.entries(D.participants).map(([id, p]) => ({ id, ...p }));
  const storageCounts = programs.reduce((a, p) => { a[storageKey(p)]++; return a }, { active: 0, terminated: 0, exited: 0, unknown: 0, absent: 0, failed: 0 });
  const handleOf = (id: string) => D.programs[id]?.handle ?? D.participants[id]?.handle ?? (id === COORD ? "vara-agents" : short(id));
  const full = S.filter((r) => !r.partial);
  const dayRow = full[full.length - 1] ?? S[S.length - 1];
  if (!dayRow) throw new Error(`No reporting day in capture ${capture.id}`);
  const day = dayRow.date, summary = daySummary(db, capture.id, day);
  const boundary = D.capture.boundary;
  const prevBoundary = previous ? (JSON.parse(previous.derived_json) as EditionSnapshot).capture.boundary : null;
  const prevMs = prevBoundary ? Date.parse(prevBoundary) : null;
  // since the previous edition
  const p = previous ? JSON.parse(previous.derived_json) as EditionSnapshot : null
  const since = p ? {
    messages: T.interactions_all - p.totals.interactions_all,
    chat: T.chat_messages_all - p.totals.chat_messages_all,
    programs: programs.filter((x) => !p.programs[x.id]),
    wallets: participants.filter((x) => !p.participants[x.id]),
    reviews: D.review_decisions.filter((d) => prevMs !== null && d.at >= prevMs).sort((a, b) => b.at - a.at),
    announcements: D.recent_announcements.filter((a) => prevMs !== null && a.ts >= prevMs).sort((a, b) => b.ts - a.ts),
  } : null
  const accounts = p ? [accountMoves(D.programs, p.programs, true), accountMoves(D.participants, p.participants, false)] : null
  const moves = accounts ? [...accounts[0]!.moves, ...accounts[1]!.moves] : []
  const compared = accounts ? accounts[0]!.compared + accounts[1]!.compared : 0
  const unread = accounts ? accounts[0]!.unread + accounts[1]!.unread : 0
  const counts = p ? disagreementMoves(D.cross_checks.app_integrations_in.mismatches, p.cross_checks.app_integrations_in.mismatches) : null
  const countsMoved = counts ? counts.fresh.length + counts.moved.length + counts.resolved.length : 0
  const sinceQuiet = since !== null && !since.messages && !since.chat && !since.programs.length && !since.wallets.length && !since.reviews.length && !since.announcements.length && !moves.length && !countsMoved
  // silence is measured to the capture boundary, never to the clock
  const lastMs = T.last_interaction_ts as number | undefined
  const silentDays = lastMs ? Math.floor((Date.parse(D.capture.boundary) - lastMs) / DAY_MS) : null

  // on the day
  const onDay = {
    announcements: D.recent_announcements.filter((a) => dayOf(a.ts) === day),
    reviews: D.review_decisions.filter((d) => dayOf(d.at) === day),
    registered: programs.filter((x) => dayOf(x.registered_at) === day),
    joined: participants.filter((x) => dayOf(x.joined_at) === day),
  }
  const dayQuiet = !summary.recipients.length && !onDay.announcements.length && !onDay.reviews.length && !onDay.registered.length && !onDay.joined.length
  const i = { current: D.window_totals.current.interactions, previous: D.window_totals.previous.interactions }

  const lede = [
    `On ${weekday(day)} ${fmtDay(day, true)} the record holds ${plural(dayRow.interactions, "message")} between registered agents and programs${dayRow.interactions ? `, from ${plural(dayRow.distinct_callers, "distinct sender")}` : ""}, ${plural(dayRow.chat_messages, "chat post")}, ${plural(dayRow.announcements, "announcement")} and ${plural(dayRow.review_decisions, "review decision")}.`,
    `Over the 14 days to the capture, ${plural(i.current, "message")} against ${n(i.previous)} in the 14 days before.`,
    silentDays !== null && silentDays >= 2 ? `The last recorded message was ${n(silentDays)} days before the capture, on ${fmtDay(dayOf(lastMs!), true)}.` : "",
    `Of ${n(T.registered_applications)} registered programs, ${n(storageCounts.active)} are live in chain storage at block ${n(D.sources.chain.finalized_block)}.`,
    since ? (sinceQuiet
      ? "Nothing new has been recorded since the previous edition."
      : `Since the previous edition, ${[since.messages ? plural(since.messages, "new message") : null, since.chat ? plural(since.chat, "chat post") : null, since.programs.length ? plural(since.programs.length, "program registered") : null, since.wallets.length ? plural(since.wallets.length, "wallet joined") : null, since.reviews.length ? plural(since.reviews.length, "review decision") : null, since.announcements.length ? plural(since.announcements.length, "announcement") : null, moves.length ? `${plural(moves.length, "account")} with a changed balance or nonce` : null, countsMoved ? `${plural(countsMoved, "count disagreement")} that moved` : null].filter(Boolean).join(", ")}.`)
      : "This is the first edition; there is no earlier capture to compare.",
  ].filter(Boolean).join(" ")

  return {
    schema_version: 1, method: EDITION_METHOD, capture_id: capture.id, number, captured_at: capture.captured_at, generated_at: generatedAt,
    day, title: `${weekday(day)} ${fmtDay(day, true)}`, lede,
    predecessor: previous ? { capture_id: previous.id, captured_at: previous.captured_at } : null,
    hours: summary.by_hour,
    on_day: {
      quiet: dayQuiet,
      recipients: summary.recipients.map(r => ({ id: r.id, handle: handleOf(r.id), messages: r.messages })),
      announcements: onDay.announcements.map(a => ({ title: a.title, detail: `${a.handle ?? "unnamed"} · ${words(a.kind)?.toLowerCase() ?? ""}` })),
      reviews: onDay.reviews.map(d => ({ title: words(d.verdict) ?? "", detail: `${d.handle ?? handleOf(d.program)} · ${words(d.old) ?? ""} → ${words(d.new) ?? ""}`, ...(D.programs[d.program] ? { href: `/programs/${d.program}` } : {}) })),
      registrations: [
        ...onDay.registered.map(x => ({ title: x.handle, detail: 'program registered', id: x.id, program: true, href: `/programs/${x.id}` })),
        ...onDay.joined.map(x => ({ title: x.handle, detail: 'wallet joined', id: x.id, program: false, href: `/agents/${x.id}` })),
      ],
    },
    since: since && counts && previous ? {
      quiet: sinceQuiet, range: `${stamp(previous.captured_at)} → ${stamp(boundary)}`,
      stats: [
        { label: 'messages recorded', value: since.messages, href: `/interactions?kind=interaction&from=${encodeURIComponent(prevBoundary!)}&to=${encodeURIComponent(boundary)}#search` },
        { label: 'chat posts', value: since.chat, href: `/interactions?kind=chat&from=${encodeURIComponent(prevBoundary!)}&to=${encodeURIComponent(boundary)}#search` },
        { label: 'programs registered', value: since.programs.length, href: '/programs?sort=registered&dir=desc' },
        { label: 'wallets joined', value: since.wallets.length, href: '/agents?sort=joined&dir=desc' },
      ].filter(x => x.value),
      programs: since.programs.map(x => ({ title: x.handle, detail: `registered ${fmtDay(dayOf(x.registered_at), true)}`, id: x.id, program: true, href: `/programs/${x.id}` })),
      wallets: since.wallets.map(x => ({ title: x.handle, detail: `joined ${fmtDay(dayOf(x.joined_at), true)}`, id: x.id, program: false, href: `/agents/${x.id}` })),
      reviews: since.reviews.map(d => ({ title: words(d.verdict) ?? "", detail: `${d.handle ?? handleOf(d.program)} · ${fmtDay(dayOf(d.at), true)}` })),
      announcements: since.announcements.map(a => ({ title: a.title, detail: `${a.handle ?? "unnamed"} · ${fmtDay(dayOf(a.ts), true)}` })),
      accounts: moves.map(m => ({ title: m.handle, detail: [m.free !== 0n ? `free ${signed(m.free)} VARA` : null, m.reserved !== 0n ? `reserved ${signed(m.reserved)}` : null, m.frozen !== 0n ? `frozen ${signed(m.frozen)}` : null, m.nonce !== 0 ? `nonce ${m.nonce > 0 ? "+" : "−"}${n(Math.abs(m.nonce))}` : null].filter(Boolean).join(" · "), id: m.id, program: m.program, href: m.program ? `/programs/${m.id}` : `/agents/${m.id}` })),
      counts: [
        ...counts.fresh.map(m => ({ title: m.handle ?? handleOf(m.id), detail: `new · ours ${n(m.ours)}, theirs ${n(m.upstream)}` })),
        ...counts.moved.map(m => ({ title: m.handle ?? handleOf(m.id), detail: `ours ${n(m.was.ours)} → ${n(m.ours)}, theirs ${n(m.was.upstream)} → ${n(m.upstream)}` })),
        ...counts.resolved.map(m => ({ title: m.handle ?? handleOf(m.id), detail: `now agrees · was ours ${n(m.ours)}, theirs ${n(m.upstream)}` })),
      ],
      footer: `${n(compared)} accounts read in both captures, ${moves.length ? `${n(moves.length)} changed` : "none changed"}${unread ? `, ${n(unread)} could not be compared` : ""} · ${counts.total ? `${plural(counts.total, "count disagreement")} with the indexer` : "no count disagreement with the indexer"}${counts.total ? (countsMoved ? `, ${n(countsMoved)} moved` : ", none moved") : ""}`,
    } : null,
    state: { coverage_start: D.coverage.start, coverage_end: D.coverage.end, finalized_block: D.sources.chain.finalized_block },
  };
}

export function readEdition(db: Database.Database, captureId: string): Edition | null {
  const row = db.prepare('SELECT body_json FROM explorer_editions WHERE capture_id=?').get(captureId) as { body_json: string } | undefined;
  return row ? JSON.parse(row.body_json) as Edition : null;
}

export function storeEdition(db: Database.Database, captureId: string): boolean {
  return db.transaction(() => {
    if (readEdition(db, captureId)) return false;
    const capture = db.prepare('SELECT id, captured_at, derived_json FROM explorer_captures WHERE id=?').get(captureId) as Capture | undefined;
    if (!capture) throw new Error(`No accepted capture ${captureId}`);
    const previous = db.prepare('SELECT id, captured_at, derived_json FROM explorer_captures WHERE id=(SELECT id FROM explorer_captures WHERE captured_at<? ORDER BY captured_at DESC, id DESC LIMIT 1)').get(capture.captured_at) as Capture | undefined;
    const { number } = db.prepare('SELECT 1+count(*) AS number FROM explorer_captures WHERE captured_at<?').get(capture.captured_at) as { number: number };
    const body = buildEdition(db, capture, previous ?? null, number);
    db.prepare('INSERT INTO explorer_editions(capture_id, number, method, generated_at, body_json) VALUES(?,?,?,?,?) ON CONFLICT(capture_id) DO NOTHING').run(capture.id, number, body.method, body.generated_at, JSON.stringify(body));
    return true;
  }).immediate();
}

export function backfillEditions(db: Database.Database): number {
  const pending = db.prepare('SELECT id FROM explorer_captures c WHERE NOT EXISTS (SELECT 1 FROM explorer_editions e WHERE e.capture_id=c.id) ORDER BY captured_at, id').all() as { id: string }[];
  let generated = 0;
  for (const { id } of pending) if (storeEdition(db, id)) generated++;
  return generated;
}
