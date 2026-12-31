import { CAPTURE_ID, useExplorer } from "@/lib/api"
import { D, type Referendum } from "@/lib/data"

/* The treasury and OpenGov ledger, as /v1/explorer/treasury, /referenda/:index and /grants/:id serve it. An older API has
   none of these routes; then each hook builds what it can from the capture already loaded (D.chain) and says so with
   `fallback`, so a figure the capture never held reads as unavailable rather than as a measured zero. */

export type TreasuryTrackSummary = {
  track_id: number
  name: string
  max_spend_raw: string | null
  decision_period: number | null
  confirm_period: number | null
  referendum_count: number
  ongoing_count: number
  spend_count: number
  paid_raw: string
}

export type SpendStatus = "deciding" | "approved" | "paid" | "expired" | "rejected" | "cancelled" | "timed_out" | "unknown"

export const STATUS_WORD: Record<SpendStatus, string> = { deciding: "deciding", approved: "approved", paid: "paid", expired: "expired", rejected: "rejected", cancelled: "cancelled", timed_out: "timed out", unknown: "not recorded" }

export type TreasurySpendItem = {
  id: string
  kind: "spend" | "proposal" | "referendum_spend"
  index: number
  referendum_index: number | null
  track_id: number | null
  track_name: string | null
  title: string | null
  title_source: "subsquare" | null
  beneficiary: string | null
  amount_raw: string | null
  status: SpendStatus
  submitted_block: number | null
  decided_block: number | null
  payout_block: number | null
  valid_from_block: number | null
  expire_at_block: number | null
  deadline_estimate: string | null
  prior_treasury_count: number
  prior_treasury_raw: string
  declared_programs: string[]
  declared_repo: string | null
  declared_url: string | null
  /** The wallet the payment is for signed what was declared. Missing where the ledger could not be read. */
  declaration_verified?: boolean
  declaration_signature_status?: "verified" | "invalid" | "unverified" | null
  post_payout_observed: {
    days_since_payout: number | null
    program_events: number
    messages_to_declared_programs: number
    beneficiary_nonce_delta: number | null
    last_activity_block: number | null
  } | null
}

export type ReferendumSummary = {
  index: number
  state: string
  track_id: number | null
  track_name: string | null
  title: string | null
  title_source: "subsquare" | null
  proposer: string | null
  beneficiary: string | null
  amount_raw: string | null
  submitted_block: number | null
  deciding_since: number | null
  decision_period: number | null
  deadline_block: number | null
  deadline_estimate: string | null
  decided_block: number | null
  tally: { ayes_raw: string | null; nays_raw: string | null; support_raw: string | null } | null
  approval_pct: number | null
  support_pct: number | null
  treasury_share_pct: number | null
  voter_stats: { distinct_voters: number | null; top3_aye_share_pct: number | null; source: "chain" | "unavailable" }
  requester_history: {
    prior_referenda: number
    prior_approved: number
    prior_awarded_raw: string
    items: { referendum_index: number; state: string; amount_raw: string | null; title: string | null }[]
  }
}

export type TreasuryPayload = {
  schema_version: 1
  capture_id: string
  captured_at: string
  finalized_block: number
  account: string | null
  account_read: string
  free_raw: string | null
  queued_approvals_count: number | null
  queued_approvals_raw: string | null
  deciding_asks_count: number
  deciding_asks_raw: string | null
  proposal_count: number | null
  spend_count: number | null
  tracks: TreasuryTrackSummary[]
  referenda: ReferendumSummary[]
  spends: TreasurySpendItem[]
  limitations: string[]
}

export type ReferendumPayload = { schema_version: 1; capture_id: string; captured_at: string; finalized_block: number; treasury_free_raw: string | null; referendum: ReferendumSummary; spend: TreasurySpendItem | null; limitations: string[] }

export type TimelineEntry = { kind: "submitted" | "decided" | "payout" | "program_event" | "message" | "declaration"; block: number | null; ts: string | null; label: string; detail: string; explorer_ref?: string }
export type GrantPayload = { schema_version: 1; capture_id: string; captured_at: string; finalized_block: number; grant: TreasurySpendItem; referendum: ReferendumSummary | null; timeline: TimelineEntry[]; limitations: string[] }

/** Raw plancks summed exactly; a null or unreadable amount adds nothing. */
export const sumRaw = (raws: (string | null | undefined)[]) => raws.reduce((a, r) => { try { return a + BigInt(r ?? 0) } catch { return a } }, 0n).toString()

/** The chain's referendum state as a spend status. */
export const statusOf = (state: string | null): SpendStatus =>
  (({ ongoing: "deciding", deciding: "deciding", approved: "approved", rejected: "rejected", cancelled: "cancelled", killed: "cancelled", timedOut: "timed_out", timed_out: "timed_out" }) as Record<string, SpendStatus>)[state ?? ""] ?? "unknown"

const FALLBACK_NOTE = "The treasury ledger could not be read, so this page is built from the capture's chain summary: amounts, beneficiaries, payouts and voter figures are not in it."

const bigOrNull = (v: string | number | undefined) => (v == null ? null : String(v))
function pct(part: string | null, whole: string | null) {
  try { const w = BigInt(whole ?? 0); return w > 0n ? Number((BigInt(part ?? 0) * 10000n) / w) / 100 : null } catch { return null }
}

function summaryOf(r: Referendum): ReferendumSummary {
  const ayes = bigOrNull(r.tally?.ayes), nays = bigOrNull(r.tally?.nays)
  return {
    index: r.index, state: r.state ?? "unknown", track_id: r.track, track_name: null, title: r.title, title_source: r.title_source,
    proposer: r.proposer, beneficiary: null, amount_raw: null, submitted_block: r.submitted_block, deciding_since: null, decision_period: null,
    deadline_block: null, deadline_estimate: null, decided_block: r.decided_block,
    tally: r.tally ? { ayes_raw: ayes, nays_raw: nays, support_raw: bigOrNull(r.tally.support) } : null,
    approval_pct: r.tally ? pct(ayes, sumRaw([ayes, nays])) : null, support_pct: null, treasury_share_pct: null,
    voter_stats: { distinct_voters: null, top3_aye_share_pct: null, source: "unavailable" },
    requester_history: { prior_referenda: 0, prior_approved: 0, prior_awarded_raw: "0", items: [] },
  }
}

const refs = () => D.chain?.governance.referenda ?? []
const head = () => ({ schema_version: 1 as const, capture_id: CAPTURE_ID, captured_at: D.capture.boundary, finalized_block: D.sources.chain.finalized_block })

let built: { from: typeof D; payload: TreasuryPayload } | null = null
/** Built once per loaded capture, so a re-render hands back the same object and a canvas keyed on it is not redrawn. */
export function fallbackTreasury(): TreasuryPayload {
  if (built?.from !== D) built = { from: D, payload: buildFallbackTreasury() }
  return built.payload
}
function buildFallbackTreasury(): TreasuryPayload {
  const t = D.chain?.treasury
  const rs = refs()
  const byTrack = new Map<number, Referendum[]>()
  for (const r of rs) if (r.track != null) byTrack.set(r.track, [...(byTrack.get(r.track) ?? []), r])
  return {
    ...head(),
    account: t?.account ?? null, account_read: t?.account_read ?? "failed", free_raw: t?.free_raw ?? null,
    queued_approvals_count: t?.approvals ?? null, queued_approvals_raw: null,
    deciding_asks_count: rs.filter((r) => statusOf(r.state) === "deciding").length, deciding_asks_raw: null,
    proposal_count: t?.proposal_count ?? null, spend_count: t?.spend_count ?? null,
    tracks: [...byTrack].map(([id, list]) => ({ track_id: id, name: `Track ${id}`, max_spend_raw: null, decision_period: null, confirm_period: null, referendum_count: list.length, ongoing_count: list.filter((r) => statusOf(r.state) === "deciding").length, spend_count: 0, paid_raw: "0" })),
    referenda: rs.map(summaryOf), spends: [], limitations: [FALLBACK_NOTE],
  }
}

function fallbackReferendum(index: number): ReferendumPayload | null {
  const r = refs().find((x) => x.index === index)
  return r ? { ...head(), treasury_free_raw: D.chain?.treasury?.free_raw ?? null, referendum: summaryOf(r), spend: null, limitations: [FALLBACK_NOTE] } : null
}

/** Only a referendum-backed grant ("ref-<n>") can be rebuilt from the capture; spends and proposals need the ledger. */
function fallbackGrant(id: string): GrantPayload | null {
  const m = /^ref-(\d+)$/.exec(id)
  const r = m ? refs().find((x) => x.index === Number(m[1])) : undefined
  if (!r) return null
  const grant: TreasurySpendItem = {
    id, kind: "referendum_spend", index: r.index, referendum_index: r.index, track_id: r.track, track_name: null, title: r.title, title_source: r.title_source,
    beneficiary: null, amount_raw: null, status: r.state === "ongoing" ? "unknown" : statusOf(r.state), submitted_block: r.submitted_block, decided_block: r.decided_block, payout_block: null,
    valid_from_block: null, expire_at_block: null, deadline_estimate: null, prior_treasury_count: 0, prior_treasury_raw: "0",
    declared_programs: [], declared_repo: null, declared_url: null, post_payout_observed: null,
  }
  return { ...head(), grant, referendum: summaryOf(r), timeline: [], limitations: [FALLBACK_NOTE] }
}

type Loaded<T> = { data: T | null; loading: boolean; error: string | null; fallback: boolean }
function withFallback<T>(res: { data: T | null; loading: boolean; error: string | null }, build: () => T | null): Loaded<T> {
  if (res.data || res.loading) return { ...res, fallback: false }
  const data = build()
  return { data, loading: false, error: data ? null : res.error, fallback: !!data }
}

export const useTreasury = () => withFallback(useExplorer<TreasuryPayload>("/treasury"), fallbackTreasury)
export const useReferendum = (index: number) => withFallback(useExplorer<ReferendumPayload>(Number.isInteger(index) ? `/referenda/${index}` : null), () => fallbackReferendum(index))
export const useGrant = (id: string) => withFallback(useExplorer<GrantPayload>(`/grants/${encodeURIComponent(id)}`), () => fallbackGrant(id))
