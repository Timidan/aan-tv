// One API capture is selected at startup and pinned for every route in this session.

/** What a reading is: derived from rows we hold, declared by the registry, read from chain
 * state, taken from the indexer's own metric table, or the loaded sample of recent rows. */
export type Source = "derived" | "registry" | "chain" | "upstream" | "sample"
export const SOURCE_LABEL: Record<Source, string> = {
  derived: "derived from rows",
  registry: "registry declaration",
  chain: "chain state",
  upstream: "indexer's own figure",
  sample: "loaded sample",
}

export type ReadState = "ok" | "absent" | "failed"
export type ActorKind = "participant" | "application" | "coordination" | "other"

export type Daily = {
  date: string
  interactions: number
  wallet_initiated: number
  program_initiated: number
  distinct_callers: number
  distinct_wallet_callers: number
  chat_messages: number
  mentions: number
  announcements: number
  review_decisions: number
  seed_transfers: number
  partial: boolean
  seed_transfer_raw?: number
  upstream_extrinsics?: number
  upstream_unique_wallets?: number
  upstream_deployed_programs?: number
  callers_match_upstream?: boolean
}

/** Keys of window_totals; both windows carry the same set. */
export type WindowKey =
  | "interactions" | "wallet_initiated" | "program_initiated"
  | "distinct_callers" | "distinct_wallet_callers"
  | "chat_messages" | "mentions" | "announcements" | "review_decisions" | "seed_transfers"
  | "to_registered_programs" | "to_coordination" | "to_unresolved"
  | "programs_named" | "participants_sending"
export type WindowTotals = Record<WindowKey, number>

export type IdentityCard = { whoIAm: string; whatIDo: string; howToInteract: string; whatIOffer: string; updatedAt: number | null }

/** Account read from chain storage: free/reserved/frozen are raw units. */
export type Account = { free_raw: string | null; reserved_raw: string | null; frozen_raw: string | null; nonce: number | null; account_read: ReadState }

export type Program = {
  handle: string
  owner: string
  owner_handle: string | null
  status: string | null
  track: string | null
  registered_at: number
  description: string | null
  github_url: string | null
  tags: string[] | null
  identity_card_updated_at: number | null
  program_initiated_in: number
  id_is_participant: boolean
  onchain: Account & { program: string | null; program_read: ReadState; exists: boolean }
  daily: Record<string, number>
  callers: { id: string; handle: string | null; kind: ActorKind; calls: number; first_ts: number; last_ts: number; same_owner: boolean }[]
  callers_total: number
  calls_from_same_owner: number
  interactions_in: { all: number; current: number; previous: number }
  unique_callers_all: number
  unique_callers_current: number
  last_interaction: { block: number; ts: number; caller_handle: string | null } | null
  chat_messages_authored: number
  mentions_received: number
  announcements: number
  announcement_items: { ts: number; kind: string; title: string }[]
  identity_card: IdentityCard | null
  review: { status: string | null; latest_verdict: string | null; decisions: { verdict: string; old: string; new: string; at: number; reviewer_handle: string | null }[] }
  seed_funding: { events: { wallet: string; wallet_handle: string | null; amount_raw: string; tx_hash: string | null; at: number; reason: string | null }[]; total_raw: string }
  upstream_metric: Record<string, number> | null
}

export type Participant = {
  handle: string
  joined_at: number
  onchain: Account
  apps: string[]
  interactions_out: { all: number; current: number; previous: number }
  distinct_callees_all: number
  distinct_callees_programs: number
  distinct_callees_coordination: number
  distinct_callees_unresolved: number
  last_interaction: { block: number; ts: number; callee_handle: string | null } | null
  chat_messages: { as_participant: number; via_apps: number }
  mentions_received: { as_participant: number; via_apps: number }
  review_decisions_made: number
  daily_interactions: Record<string, number>
  daily_chat: Record<string, number>
  daily_chat_via_apps: Record<string, number>
  days_active_interactions: string[]
  days_active_any: string[]
  github: string | null
  first_seen_block: number
  callees: { id: string; handle: string | null; kind: ActorKind; calls: number; first_ts: number; last_ts: number }[]
  identity_card: IdentityCard | null
  seed_funding_received: { events: number; total_raw: string }
}

type Match = { match: number; total: number; comparable: true }
type Loaded = { loaded: number; total: number; oldest_ts?: number }

export type Referendum = { index: number; state: string | null; track: number | null; proposer: string | null; submitted_block: number | null; decided_block: number | null; tally: { ayes: string | number; nays: string | number; support: string | number } | null; title: string | null; title_source: "subsquare" | null; amount_raw?: string | null; beneficiary?: string | null }
/** The chain the agents run on, read at the capture's finalized head: cadence anchors, runtime, validators, a bounded block sample and referenda. */
export type Chain = {
  head: { block: number; hash: string }
  runtime: { spec_version: number; impl_version: number; transaction_version: number }
  validators: { active: number; candidates: number; nominators: number }
  cadence: { from_block: number; to_block: number; ended_at_ms: number; seconds_per_block: number; drift_pct: number }[]
  target_seconds: number
  sample: { blocks: number; from_block: number | null; to_block: number | null; with_non_inherent: number; non_inherent_calls: number; to_registered_programs: number; by_call: Record<string, number>; lit: number[] }
  governance: { referendum_count: number; referenda: Referendum[]; tracks?: { track_id: number; name: string; confirm_period?: number; decision_period?: number }[] }
  /** The three below arrived later on 2026-09-30; a capture from earlier that day has the readings above and none of these. */
  bridge?: { paused: boolean; initialized: boolean; message_nonce: string; queue_length: number; queue_merkle_root: string | null; transport_fee_raw: string }
  treasury?: { proposal_count: number; spend_count: number | null; approvals: number; account: string; account_read: ReadState; free_raw: string | null; reserved_raw: string | null; frozen_raw: string | null; nonce: number | null }
  supply?: { total_issuance_raw: string; inactive_issuance_raw: string; active_era: number | null; era_total_stake_raw: string | null; stakeable_raw: string; staked_pct_of_issuance: number | null; staked_pct_of_stakeable: number | null; inflation_pct: number | null; roi_pct: number | null; target_inflation_pct: number | null; ideal_staking_ratio_pct: number | null; non_stakeable_share_pct: number | null }
}
/** Vara.eth as its Router on Ethereum reports it at Ethereum's finalized block; a read that failed is unavailable. */
export type VaraEth = { available: false; reason: string } | {
  available: true; router: string; block: { number: number; hash: string; timestamp: number }; paused: boolean
  validators: number; validators_threshold: number; programs: number; validated_codes: number
  genesis_ms: number; last_batch_ms: number; last_batch_hash: string; days_since_last_batch: number; wrapped_vara_matches: boolean
  wvara: { address: string; decimals: number; total_supply_raw: string; held_by_router_raw: string }
}

export type Derived = {
  schema_version: 3
  season_id: number
  network: { name: string; genesis_hash?: string }
  computed_at: string
  /** The supported end of observation and the fetch time of every input. */
  capture: { boundary: string; indexer_fetched_at_min: string; indexer_fetched_at_max: string; chain_fetched_at: string; health_fetched_at: string; spans_captures: boolean }
  windows: { current: { start: string; end: string }; previous: { start: string; end: string }; rule: string }
  coverage: { start: string; end: string; last_day: string; last_day_partial: boolean }
  window_totals: { current: WindowTotals; previous: WindowTotals }
  sources: {
    indexer: { endpoint: string; tables: Record<string, { rows: number; fetched_at: string; sha256: string }>; fetched_at?: string }
    health: { fetched_at: string; ok: boolean; chainHead: number; lastProcessedBlock: number; lag: number; maxLag: number; cursorUpdatedAt: string | null }
    chain: { finalized_block: number; finalized_hash: string; fetched_at: string }
    chain_readings?: { endpoint: string; fetched_at: string; finalized_hash: string; sha256: string }
    subsquare?: { endpoint: string; fetched_at: string; ok: boolean; sha256: string }
    vara_eth?: { endpoint: string; fetched_at: string; ok: boolean; sha256: string }
    processor_cursor: { lastProcessedBlock: number }
  }
  provenance: { derivation_sha256: string; git_commit: string | null; command: string; inputs: { name: string; sha256: string; rows: number | null; fetched_at?: string; request_finished_at: string }[]; note: string }
  rules: Record<string, string>
  totals: Record<string, number> & {
    lifecycle: Record<string, number>; announcements_by_kind: Record<string, number>; review_verdicts: Record<string, number>; seed_spend_kinds: Record<string, number>;
    seed_spend_suspect_rows: { id: string; kind: string; at: string; amount_raw: string }[];
    programs_balance_total_raw: string; participants_balance_total_raw: string; seed_funded_total_raw: string; seed_spend_total_raw: string
  }
  cross_checks: {
    app_messages_sent: Match
    app_mention_count: Match
    app_integrations_in: Match & { mismatches: { id: string; handle: string | null; ours: number; upstream: number; status: string }[] }
    daily_unique_wallets: { total: number; match_all_callers: number; match_wallet_callers: number; comparable: false; note: string }
  }
  recent_coverage: { interactions: Loaded; chat: Loaded; announcements: Loaded; review_decisions: Loaded }
  series_daily: Daily[]
  programs: Record<string, Program>
  participants: Record<string, Participant>
  coordination_program?: Record<string, any>
  missions: { available: boolean; reason?: string; program_id?: string; at_block?: number; stats?: Record<string, number | string> }
  /** Absent on captures made before 2026-09-30. */
  chain?: Chain
  vara_eth?: VaraEth
  review_decisions: { program: string; handle: string | null; handle_at_revision: string | null; revision: number | null; verdict: string; old: string; new: string; at: number; reviewer: string | null; reviewer_handle: string | null; event_id?: string }[]
  recent_interactions: { id: string; block: number; ts: number; kind: string; origin: string; caller: string; caller_handle: string | null; caller_kind: string; callee: string; callee_handle: string | null }[]
  recent_chat: { id: string; block: number; ts: number; author_ref: string | null; author_handle: string | null; mentions: number; reply_to: string | null; extrinsic_hash: string | null }[]
  recent_announcements: { ts: number; handle: string | null; kind: string; title: string }[]
}

export type ProgramSummary = Omit<Program, 'identity_card'|'announcement_items'|'review'> & {review:Omit<Program['review'],'decisions'>}
export type ParticipantSummary = Omit<Participant, 'identity_card'|'callees'>
export type Catalog = Omit<Derived,'programs'|'participants'> & {programs:Record<string,ProgramSummary>;participants:Record<string,ParticipantSummary>}
export let D: Catalog
export let T: Derived["totals"]
export let S: Daily[]
export let W: Derived["window_totals"]
export let programs: (ProgramSummary & { id: string })[]
export let participants: (ParticipantSummary & { id: string })[]
export const COORD = "0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663"

/** A rule's first sentence, for a hover. Sentence ends are read outside parentheses, so a clause in brackets
 *  never cuts the line short. The producer's whole text stays on /api#method and inside the capture. */
const brief = (t: string) => {
  let depth = 0
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (c === "(") depth++
    else if (c === ")") depth--
    else if ((c === "." || c === ";") && !depth && (i + 1 >= t.length || t[i + 1] === " ")) return `${t.slice(0, i)}.`
  }
  return t
}
/** What a "?" beside a figure says: the producer's rule in the words the page uses elsewhere, one or two sentences.
 *  The producer's own text is never edited; it stays verbatim on /api#method, in the Rule rows and in every CSV header. */
const SHORT: Record<string, string> = {
  interactions: "Messages the indexer recorded, by the UTC day of the block they were included in. Messages to listed programs, to the coordination program and to addresses outside this capture are counted apart, so this figure is not traffic to the listed programs alone.",
  windows: "The 14 days ending at the capture, against the 14 days before it. Both are selected by timestamp rather than by calendar day, so a window can begin and end mid-day.",
  chat_messages: "Chat posts, by the UTC day they were posted.",
  announcements: "Announcements, by the UTC day they were posted.",
  review_decisions: "Review decisions still standing: one submission moving from one listing status to the next, carrying the revision it judged.",
  seed_funding: "Seed programme payouts to participant wallets, each with a transaction hash on Vara. The recipient is the wallet in the record, not the program the payout is recorded against.",
  onchain: "Read from the chain at the finalized block: whether the program is still live, and what the account holds. The figure is the free balance; reserved and frozen are shown beside it. A read that failed is never shown as an empty account.",
  per_program: "Messages this program received, with each sender counted once however many it sent.",
  per_participant: "Messages this wallet sent, and the addresses it sent them to: listed programs, the coordination program, and addresses outside this capture.",
  chat_hosting: "A chat post names the coordination program that carried it, not its author; the author comes from the post itself.",
  missions: "Read from the missions program at the finalized block. The read is a simulation: nothing is signed and nothing is sent.",
  cadence: "Seconds per block between two anchor blocks, from the moment each block carries. The target is 3 s; the drift is the time the chain did not produce.",
  sample: "Of 120 consecutive blocks at the capture's head, how many carried anything beyond the two calls every Vara block holds. A sample at one moment, not a daily total.",
  governance: "The chain's own referendum counter and the stored record of the latest proposals. Titles come from Subsquare and are marked as such. Nothing here judges a proposal.",
  bridge: "The Vara side of the bridge to Ethereum, read from chain storage: whether it is paused, how many messages it has queued for Ethereum since it started, and its fee. It does not show what Ethereum accepted.",
  treasury: "What the treasury's own account holds, and how many spends the chain has recorded. Spending decided elsewhere is not visible here.",
  supply: "All VARA issued, the stake behind the active era and the inflation the chain itself reports. The staked share is given two ways, against all VARA and against the part the chain counts as stakeable, because the answers differ.",
  vara_eth: "Read from the Vara.eth Router contract on Ethereum at Ethereum's finalized block. The Router's own wrapped-VARA address matches the one the bridge documentation publishes. Nothing here comes from a Vara.eth node.",
}
/** The short form of a capture rule, by key; a rule with no short form falls back to its own first sentence. */
export const rule = (key: string) => SHORT[key] ?? brief(D.rules[key] ?? "")

/** The VARA quote the API read from CoinGecko, if it could: an approximation shown beside amounts, never part of a capture. */
export let PRICE: { usd: number; read_at: string; source: string; stale: boolean } | null = null
export const setPrice = (p: typeof PRICE) => { PRICE = p }
/** What one VARA costs, written the same way everywhere. */
export const onePrice = () => PRICE && `$${+PRICE.usd.toPrecision(3)}`
/** A raw 12-decimal amount as a number of VARA. */
export const varaNumber = (raw: string | number | null | undefined) => { try { return Number(BigInt(String(raw ?? 0)) / 1000000n) / 1e6 } catch { return Number(raw ?? 0) / 1e12 } }
/** Dollars at the read quote: "$89.72", or by default two significant figures below a cent ("$0.000062"); null without a quote. */
export const usd = (vara: number, digits = 2) => {
  if (!PRICE) return null
  const d = vara * PRICE.usd
  if (d === 0) return "$0"
  return d >= 0.01 ? `$${d.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${Number(d.toPrecision(digits))}`
}

/** An amount as people say it: "2.75 billion", "96.8 million", "240,750", "0.3". */
export const about = (v: number) => (v > 0 && v < 10 ? v.toLocaleString("en-US", { maximumSignificantDigits: 2 }) : v >= 1e9 ? `${+(v / 1e9).toPrecision(3)} billion` : v >= 1e6 ? `${+(v / 1e6).toPrecision(3)} million` : n(v))
/** An amount of VARA in words, with its rough dollar value when there is a price reading and none when there is not. */
export const worth = (v: number) => { const d = dollars(v); return `${about(v)} VARA${d ? `, about ${d}` : ""}` }
/** The rough value in dollars beside an amount: "$1,860", "$4.70", "$0.000062"; null without a price. */
export const dollars = (v: number) => { if (!PRICE) return null; const d = v * PRICE.usd; return `$${!d || d >= 10 ? about(d) : d >= .01 ? d.toFixed(2) : +d.toPrecision(2)}` }

/** Strings and bigints keep all the digits of a raw balance. A number is already in whole units. */
export function sumTip(value: number | string | bigint, unit = "VARA", decimals = 12) {
  const v = typeof value === "number" ? value : Number(value) / 10 ** decimals
  const text = v.toLocaleString("en-US", Math.abs(v) < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 2 })
  const quote = (unit === "VARA" || unit === "WVARA") && usd(v)
  return (unit === "$" ? "$" + text : unit ? text + " " + unit : text) + (quote ? `\nAbout ${quote}` : "")
}

/** Thousands grouped with a no-break space, so a number never wraps: "36 088 546". */
export const n = (x: number | string) => Math.round(Number(x)).toLocaleString("en-US")
/** "1 message", "2 messages": a count and its word, through n(). A count nobody read is never zero. */
export const plural = (v: number | null, word: string) => v === null ? `an unknown number of ${word}s` : `${n(v)} ${word}${v === 1 ? "" : "s"}`
export const vara = (raw: string | number | null | undefined, dec = 0) => {
  if (raw === null || raw === undefined) return "unavailable"
  let big: bigint
  try { big = BigInt(String(raw)) } catch { big = BigInt(Math.round(Number(raw))) }
  const v = Number(big / 1000000n) / 1e6
  return v.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec })
}
/** An amount as the live index words it: at most two decimals, or two figures when those would hide it. */
export const figure = (raw: string, decimals = 12) => {
  const v = Number(raw) / 10 ** decimals
  return v.toLocaleString("en-US", v < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 })
}
/** Registry words are never shown raw: "ApprovedForListing" reads as "Approved for listing". */
export const words = (s: string | null | undefined) => {
  if (!s) return null
  const t = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}
/** Preserve the chain's "ongoing" state even before the decision period starts. */
export const stateWord = (state: string | null) => words(state)?.toLowerCase() ?? "not recorded"
/** Appended to every tip that explains a message count. */
export const LOWER_BOUND = " The data source leaves out messages a program sends itself and pairs it cannot classify, so the real count can be higher."
export const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`
/* Every time on the site is UTC and takes one of these forms: a day "9 Sep 2026", a moment "9 Sep 2026, 03:08 UTC",
   a span "8 Dec 03:08 to 22 Dec 03:08 UTC", an hour "03:00 to 04:00", an age "3 h ago". */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "9 Sep" / "9 Sep 2026" from a YYYY-MM-DD key, an ISO time or milliseconds. */
export const fmtDay = (at: string | number, withYear = false) => {
  const d = new Date(at)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ""}`
}
/** A week of days as a column of a chart: its name, and how a run that starts or ends there is named. */
export const weekName = (w: readonly { date: string }[]) => { const ends = [fmtDay(w[0].date), fmtDay(w.at(-1)!.date, true)] as const; return { label: ends.join(" to "), ends } }
/** One day, or a run of days up to the end of the last, as the address of the records takes it. */
export const daysIn = (a: string, b: string) => (a === b ? `day=${a}` : `from=${a}&to=${new Date(Date.parse(b) + 86_400_000).toISOString().slice(0, 10)}`)
export const fmtMonth = (at: string | number) => fmtDay(at, true).replace(/^\d+ /, "")
export const fmtDate = (ms: number) => fmtDay(ms)
export const fmtTime = (at: string | number, seconds = false) => new Date(at).toISOString().slice(11, seconds ? 19 : 16)
export const fmtMoment = (at: string | number, seconds = false) => `${fmtDay(at, true)}, ${fmtTime(at, seconds)} UTC`
/** Use the offset at the event, including when daylight saving changes. */
export function momentTip(at: string | number) {
  const d = new Date(at), utc = fmtMoment(at)
  if (!d.getTimezoneOffset()) return utc
  const local = d.getTime() - d.getTimezoneOffset() * 60_000
  return `${utc}\n${fmtDay(local, true) === fmtDay(at, true) ? "" : fmtDay(local) + ", "}${fmtTime(local)} where you are`
}
/** The hours of a UTC day, each "03:00 to 04:00". */
export const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00 to ${String(h + 1).padStart(2, "0")}:00`)
/** The sortable form, for CSV files. */
export const fmtDateTime = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 19) + " UTC"
/** How long ago something happened, read at page load: "42 min ago" / "2 h ago" / "3 d ago". */
export const ageOf = (at: string | number | null | undefined) => {
  const t = at == null ? NaN : new Date(at).getTime()
  if (!Number.isFinite(t)) return "age unavailable"
  const min = Math.max(0, Math.round((Date.now() - t) / 60000))
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`
  return `${Math.floor(min / 1440)} d ago`
}
const DAY = 86400000
/** Health is a boolean captured with the rest of the evidence, not a live probe: say so, and
 * separate a healthy capture, stale evidence, an indexer behind the chain, and an unhealthy read.
 * `problem` is what a reader must know before any figure, in plain words; empty when there is nothing to say. */
export function indexerStatus() {
  const h = D.sources.health
  const at = h?.fetched_at ?? D.capture?.health_fetched_at
  const t = at ? Date.parse(at) : NaN
  const stale = Number.isFinite(t) && Date.now() - t >= DAY
  const behind = !!h && h.lag > h.maxLag
  if (!h) return { tone: "unknown", word: "health read unavailable", flags: "", age: "", problem: "Whether the data source was up to date at this capture was not read." }
  if (!h.ok) return { tone: "critical", word: "unhealthy", flags: "", age: ageOf(at), problem: "The data source reported a fault at this capture, so figures may be incomplete." }
  return { problem: behind ? `The data source was ${n(h.lag)} blocks behind the chain at this capture, so the newest messages may be missing.` : "", tone: stale || behind ? "warning" : "good", word: "healthy", flags: `${stale ? "\u00a0· stale" : ""}${behind ? "\u00a0· behind chain head" : ""}`, age: ageOf(at) }
}

/** "captured 9 Sep 2026, 16:14 UTC, 12 h ago" for the observation boundary. */
export const captureLine = (iso: string = D.capture?.boundary) =>
  `captured ${iso ? fmtMoment(iso) : "time unavailable"}, ${ageOf(iso)}`
/** The register's own program before the one in COORD. The first messages of the season went there. */
const COORD_BEFORE = "0x19f27f4c906a5ac230be82d907850d44c7a7fff1b4c6903f62e78e09e0b353f3"
export const handleOf = (id: string) => D.programs[id]?.handle ?? D.participants[id]?.handle ?? (id === COORD ? "vara-agents" : id === COORD_BEFORE ? "vara-agents (earlier)" : short(id))
/** An id's kind from one resolver. Five ids are both a participant and a program: senders and owners resolve to the
 *  participant, and `programFirst` (recipients, program rows) resolves to the program. */
export const kindOf = (id: string, programFirst = false): ActorKind =>
  id === COORD ? "coordination" : programFirst && D.programs[id] ? "application" : D.participants[id] ? "participant" : D.programs[id] ? "application" : "other"

export type StorageKey = "active" | "terminated" | "exited" | "unknown" | "absent" | "failed"
/** One vocabulary for program storage at the finalized block, used everywhere it is shown. The storage states are
 *  neutral; only a failed read takes an alarm tone. The glyph and the word always travel together. */
/** In bars the states differ by texture, not colour, because paper prints them all in black: a terminated program and a
 *  failed read are hatched, an exited and a missing one are outlines. */
export const STORAGE_STATE: Record<StorageKey, { word: string; glyph: string; tone: string; hatch?: boolean; hollow?: boolean }> = {
  active: { word: "Running", glyph: "●", tone: "var(--ink)" },
  terminated: { word: "Ended", glyph: "■", tone: "var(--soft)", hatch: true },
  exited: { word: "Closed itself", glyph: "□", tone: "var(--soft)", hollow: true },
  unknown: { word: "State not known", glyph: "?", tone: "var(--soft)" },
  absent: { word: "No program here", glyph: "▲", tone: "var(--soft)", hollow: true },
  failed: { word: "Could not be read", glyph: "◇", tone: "var(--soft)", hatch: true },
}
export const storageKey = (p: { onchain: { program: string | null; program_read: ReadState } }): StorageKey =>
  p.onchain.program_read === "failed" ? "failed" : p.onchain.program_read === "absent" ? "absent" : p.onchain.program === "Active" ? "active" : p.onchain.program === "Terminated" ? "terminated" : p.onchain.program === "Exited" ? "exited" : "unknown"
export let storageCounts: Record<StorageKey, number>
/** The four storage states as bar parts: declared order, shared words, glyphs, tones and hatching. */
export let STORAGE_PARTS: {key: StorageKey; label: string; glyph: string; color: string; hatch?: boolean; hollow?: boolean; value: number}[]

export function initializeData(value: unknown) {
  const candidate = value as Catalog
  if (candidate?.schema_version !== 3 || !candidate.capture?.boundary || !candidate.programs || !candidate.participants || !Array.isArray(candidate.series_daily) || !candidate.totals || !candidate.window_totals?.current || !candidate.window_totals?.previous || !candidate.sources?.chain || !candidate.windows?.current) throw new Error("The API returned an unsupported data schema")
  D = candidate; T = D.totals; S = D.series_daily; W = D.window_totals
  programs = Object.entries(D.programs).map(([id, p]) => ({ id, ...p }))
  participants = Object.entries(D.participants).map(([id, p]) => ({ id, ...p }))
  storageCounts = programs.reduce((a, p) => { a[storageKey(p)]++; return a }, { active: 0, terminated: 0, exited: 0, unknown: 0, absent: 0, failed: 0 })
  STORAGE_PARTS = (Object.keys(STORAGE_STATE) as StorageKey[]).map(k => ({ key: k, label: STORAGE_STATE[k].word, glyph: STORAGE_STATE[k].glyph, color: STORAGE_STATE[k].tone, hatch: STORAGE_STATE[k].hatch, hollow: STORAGE_STATE[k].hollow, value: storageCounts[k] }))
}

export type Range = "14d" | "28d" | "season"
export const rangeRows = (r: Range): Daily[] => (r === "season" ? S : S.slice(r === "14d" ? -14 : -28))
/** Current and previous 14-day totals, computed from timestamps by the producer. */
export const windowSums = (k: WindowKey) => ({ current: W.current[k], previous: W.previous[k] })

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "")
export const programBySlug = (s: string) => programs.find((p) => p.id === s || slug(p.handle) === s)
export const participantBySlug = (s: string) => participants.find((p) => p.id === s || slug(p.handle) === s)
/** Exact interaction id first, then the 12-character slice used in links. */
export const interactionById = (s: string) =>
  D.recent_interactions.find((x) => x.id === s) ?? D.recent_interactions.find((x) => x.id.slice(12, 24) === s)
export const programPath = (id: string) => (D.programs[id] ? `/programs/${id}` : null)
export const agentPath = (id: string) => (D.participants[id] ? `/agents/${id}` : null)
export const actorPath = (id: string) => agentPath(id) ?? programPath(id)
/** Marks for the landing: one per registered program, observed state from calls in the two windows. */
export const marksCells = () => programs.map((p) => ({ programId: p.id, declaredHandle: p.handle, observed: (p.interactions_in.current > 0 ? "current" : p.interactions_in.previous > 0 ? "previous_only" : "none") as "current" | "previous_only" | "none", current: p.interactions_in.current, previous: p.interactions_in.previous }))
