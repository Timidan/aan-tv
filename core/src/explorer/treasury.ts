import { readFile } from 'node:fs/promises';
import type Database from 'better-sqlite3';
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { ApiProblem } from '../api/errors.js';
import { declarationSignMessage, normalizeAccountHex, verifyVaraSignature } from './signatures.js';

const link = Type.Union([Type.Null(), Type.String({ pattern: '^https?://[^\\s]+$' })]);
const address = Type.String({ pattern: '^(?:0x[a-fA-F0-9]{64}|[1-9A-HJ-NP-Za-km-z]{46,49})$' });
const signatureHex = Type.String({ pattern: '^0x[a-fA-F0-9]{128}(?:[a-fA-F0-9]{2})?$' });
const isoTimestamp = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})$' });

const DeclarationBase = {
  referendum_index: Type.Optional(Type.Integer({ minimum: 0 })),
  spend_id: Type.Optional(Type.String({ pattern: '^(spend|proposal|ref)-[0-9]+$' })),
  declared_programs: Type.Array(Type.String({ pattern: '^0x[a-f0-9]{64}$' }), { uniqueItems: true }),
  declared_repo: link,
  declared_url: link,
  declared_at: isoTimestamp,
};

export const DeclarationIntake = Type.Object({
  ...DeclarationBase,
  beneficiary: address,
  signature: signatureHex,
}, { additionalProperties: false });
export type DeclarationIntakeItem = Static<typeof DeclarationIntake>;

const Declarations = Type.Object({
  schema_version: Type.Literal(1),
  items: Type.Array(Type.Object({
    ...DeclarationBase,
    beneficiary: Type.Optional(address),
    signature: Type.Optional(signatureHex),
    verified: Type.Optional(Type.Boolean()),
  }, { additionalProperties: false })),
}, { additionalProperties: false });
export type Declaration = Static<typeof Declarations>['items'][number] & {
  signature_status?: 'verified' | 'invalid' | 'unverified';
  signer_hex?: string | null;
};

export async function readDeclarations(path: string): Promise<Declaration[]> {
  let doc: unknown;
  try { doc = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new ApiProblem(500, 'internal-error', 'Explorer declarations file could not be read.');
  }
  if (!Value.Check(Declarations, doc) || doc.items.some(d => (!d.spend_id && d.referendum_index == null) || !Number.isFinite(Date.parse(d.declared_at)))) {
    throw new ApiProblem(500, 'internal-error', 'Explorer declarations file is invalid.');
  }
  const verified = await Promise.all(doc.items.map(async (item): Promise<Declaration> => {
    if (!item.beneficiary || !item.signature) {
      return { ...item, signature_status: 'unverified', signer_hex: item.beneficiary ? normalizeAccountHex(item.beneficiary) : null };
    }
    const check = await verifyVaraSignature(
      declarationSignMessage({
        referendum_index: item.referendum_index,
        spend_id: item.spend_id,
        beneficiary: item.beneficiary,
        declared_programs: item.declared_programs,
        declared_repo: item.declared_repo,
        declared_url: item.declared_url,
        declared_at: item.declared_at,
      }),
      item.signature,
      item.beneficiary,
    );
    return {
      ...item,
      signature_status: check.valid ? 'verified' : 'invalid',
      signer_hex: check.signer_hex,
    };
  }));
  return verified.sort((a, b) => Date.parse(b.declared_at) - Date.parse(a.declared_at));
}

type Entry = {
  index: number; referendum_index?: number | null; track_id?: number | null; track?: number | null;
  beneficiary?: string | null; amount_raw?: string | null; amount?: string; value?: string;
  submitted_block?: number | null; decided_block?: number | null; payout_block?: number | null;
  payout_at?: string | null; valid_from_block?: number | null; expire_at_block?: number | null;
  status?: string; payment_state?: Record<string, unknown>; deadline_estimate?: string | null;
};
type Ref = Entry & {
  state: string | null; title?: string | null; title_source?: string; proposer?: string | null;
  deciding_since?: number | null; decision_period?: number | null; deadline_block?: number | null;
  tally?: Record<string, unknown> | null; proposal_read?: string;
};
type Track = { track_id: number; name: string; max_spend_raw?: string; decision_period?: number; confirm_period?: number };
export type TreasurySnapshot = {
  sources?: { chain?: { finalized_block?: number } };
  chain?: {
    head?: { block: number }; supply?: { total_issuance_raw?: string };
    governance?: { tracks?: Track[]; referenda?: Ref[]; referendum_count?: number };
    treasury?: {
      account?: string; account_read?: string; free_raw?: string | null;
      proposal_count?: number | null; spend_count?: number | null; approvals?: number | null;
      approval_indices?: number[] | null; spends?: Entry[] | null; proposals?: Entry[] | null;
    };
  };
  programs?: Record<string, { registered_at?: number; registered_block?: number }>;
};
type Capture = { id: string; captured_at: string };
type TimelineEvent = {
  kind: 'submitted' | 'decided' | 'payout' | 'program_event' | 'message' | 'declaration';
  block: number | null; ts: string | null; label: string; detail: string; explorer_ref?: string;
};
type HistoryItem = { referendum_index: number; state: string; amount_raw: string | null; title: string | null };
type Observed = {
  days_since_payout: number | null; program_events: number; messages_to_declared_programs: number;
  beneficiary_nonce_delta: number | null; last_activity_block: number | null;
};

// Polkadot serializes large balances as hex and smaller ones as JSON integers.
function raw(value: unknown): string | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  return typeof value === 'string' && /^(?:0x[0-9a-fA-F]+|[0-9]+)$/.test(value) ? BigInt(value).toString() : null;
}
const sum = (items: { amount_raw: string | null }[]) => items.reduce((s, x) => s + BigInt(x.amount_raw ?? '0'), 0n).toString();
const total = (items: { amount_raw: string | null }[]) => items.some(x => x.amount_raw === null) ? null : sum(items);
const pct = (a: string | null, b: string | null) => a === null || !b || b === '0' ? null : Number(BigInt(a) * 1000000n / BigInt(b)) / 10000;
const amount = (e: Entry) => raw(e.amount_raw ?? e.amount ?? e.value);
const trackId = (e: Entry) => e.track_id ?? e.track ?? null;

export function formatVara(value: string | null) {
  if (value == null || !/^\d+$/.test(value)) return 'unavailable';
  const digits = value.padStart(13, '0'), fraction = digits.slice(-12).replace(/0+$/, '');
  return BigInt(digits.slice(0, -12)).toLocaleString('en-GB') + (fraction ? '.' + fraction : '') + ' VARA';
}

function status(value: unknown) {
  switch (typeof value === 'string' && value.toLowerCase()) {
    case 'deciding': return 'deciding';
    case 'approved': return 'approved';
    case 'paid': return 'paid';
    case 'expired': return 'expired';
    case 'rejected': return 'rejected';
    case 'canceled': case 'cancelled': return 'cancelled';
    case 'timedout': case 'timed_out': return 'timed_out';
    default: return 'unknown';
  }
}

export function deriveTreasury(capture: Capture, data: TreasurySnapshot) {
  const chain = data.chain, gov = chain?.governance, t = chain?.treasury;
  const finalized_block = chain?.head?.block ?? data.sources?.chain?.finalized_block ?? null;
  const free_raw = t?.account_read === 'ok' ? raw(t.free_raw) : null;
  const refs = gov?.referenda ?? [], tracks = new Map((gov?.tracks ?? []).map(track => [track.track_id, track]));
  const limitations = [
    'History and totals cover captured rows only. Prior awards sum known approved requests, while prior beneficiary totals sum earlier recorded payments.',
    'Voter identities and vote concentration are unavailable. Support uses captured total issuance. Deadlines are estimates.',
  ];
  if (finalized_block === null) limitations.push('The finalized block is unavailable.');
  if (free_raw === null) limitations.push('The treasury free balance is unavailable.');
  if (!t?.spends || !t.proposals) limitations.push('Spend or proposal entries are unavailable. Counters alone do not establish payments.');
  if (t?.proposal_count == null || t.approvals == null) limitations.push('Missing counters use the number of matching entries observed in this capture.');
  if (!gov?.tracks) limitations.push('Track metadata is unavailable. Only recorded track IDs and periods are shown.');
  else if (gov.tracks.some(track => track.max_spend_raw == null)) limitations.push('Spend limits are unavailable where the captured track metadata omits them.');
  if (refs.some(r => !r.proposer)) limitations.push('Requester history is limited to matching recorded proposers. An absent proposer yields no matches.');
  if (!gov?.referenda || (gov.referendum_count ?? 0) > refs.length) limitations.push('The capture does not include the full referendum history.');
  const unread = refs.filter(r => r.proposal_read === 'unavailable' || (!r.proposal_read && amount(r) === null));
  if (unread.length) limitations.push('Some proposal calls are unavailable. Only identified treasury requests are counted.');
  if (refs.some(r => r.proposal_read === 'other_call')) limitations.push('Only direct treasury calls are decoded. Wrapper calls may contain additional requests.');
  const referenda = refs.map(r => {
    const track_id = trackId(r), track = track_id === null ? undefined : tracks.get(track_id);
    const tally = r.tally ? {
      ayes_raw: raw(r.tally.ayes_raw ?? r.tally.ayes), nays_raw: raw(r.tally.nays_raw ?? r.tally.nays),
      support_raw: raw(r.tally.support_raw ?? r.tally.support),
    } : null;
    const votes = tally?.ayes_raw != null && tally.nays_raw != null ? String(BigInt(tally.ayes_raw) + BigInt(tally.nays_raw)) : null;
    const title = r.title_source === 'subsquare' ? r.title ?? null : null;
    const period = r.decision_period ?? (r.state === 'ongoing' ? track?.decision_period : null) ?? null;
    return {
      index: r.index, state: r.state ?? 'unavailable', track_id, track_name: track?.name ?? null,
      title, title_source: title ? 'subsquare' as const : null, proposer: r.proposer ?? null,
      beneficiary: r.beneficiary ?? null, amount_raw: amount(r), submitted_block: r.submitted_block ?? null,
      deciding_since: r.deciding_since ?? null, decision_period: period,
      deadline_block: r.deadline_block ?? (r.deciding_since != null && period !== null ? r.deciding_since + period : null),
      deadline_estimate: r.deadline_estimate ?? null, decided_block: r.decided_block ?? null, tally,
      approval_pct: pct(tally?.ayes_raw ?? null, votes), support_pct: pct(tally?.support_raw ?? null, raw(chain?.supply?.total_issuance_raw)),
      treasury_share_pct: pct(amount(r), free_raw),
      voter_stats: { distinct_voters: null, top3_aye_share_pct: null, source: 'unavailable' as const },
      requester_history: { prior_referenda: 0, prior_approved: 0, prior_awarded_raw: '0', items: [] as HistoryItem[] },
    };
  });
  for (const r of referenda) {
    const prior = referenda.filter(x => r.proposer && x.proposer === r.proposer && x.index < r.index);
    const approved = prior.filter(x => x.state === 'approved');
    r.requester_history = {
      prior_referenda: prior.length, prior_approved: approved.length, prior_awarded_raw: sum(approved),
      items: prior.map(x => ({ referendum_index: x.index, state: x.state, title: x.title, amount_raw: x.amount_raw })),
    };
  }
  const approvals = new Set(t?.approval_indices ?? []);
  function item(e: Entry, kind: 'spend' | 'proposal' | 'referendum_spend') {
    const isRef = kind === 'referendum_spend';
    const referendum_index = isRef ? e.index : e.referendum_index ?? null;
    const ref = referenda.find(r => r.index === referendum_index);
    const track_id = trackId(e) ?? ref?.track_id ?? null;
    let state = e.status;
    if (isRef && ref) state = ref.state === 'ongoing' && ref.deciding_since !== null ? 'deciding' : ref.state;
    if (kind === 'proposal' && approvals.has(e.index)) state = 'approved';
    if (kind === 'spend' && e.payment_state && Object.hasOwn(e.payment_state, 'pending')) {
      state = finalized_block !== null && e.expire_at_block != null && finalized_block > e.expire_at_block ? 'expired' : 'approved';
    }
    return {
      id: (isRef ? 'ref' : kind) + '-' + e.index, kind, index: e.index, referendum_index, track_id,
      track_name: track_id === null ? null : tracks.get(track_id)?.name ?? null,
      title: ref?.title ?? null, title_source: ref?.title_source ?? null,
      beneficiary: e.beneficiary ?? ref?.beneficiary ?? null, amount_raw: amount(e) ?? ref?.amount_raw ?? null,
      status: status(e.payout_block != null ? 'paid' : state),
      submitted_block: e.submitted_block ?? ref?.submitted_block ?? null, decided_block: e.decided_block ?? ref?.decided_block ?? null,
      payout_block: e.payout_block ?? null, valid_from_block: e.valid_from_block ?? null, expire_at_block: e.expire_at_block ?? null,
      deadline_estimate: e.deadline_estimate ?? ref?.deadline_estimate ?? null, prior_treasury_count: 0, prior_treasury_raw: '0',
      declared_programs: [] as string[], declared_repo: null as string | null, declared_url: null as string | null,
      declaration_verified: false, declaration_signature_status: null as 'verified' | 'invalid' | 'unverified' | null,
      post_payout_observed: null as Observed | null,
    };
  }
  const spends = [...(t?.spends ?? []).map(e => item(e, 'spend')), ...(t?.proposals ?? []).map(e => item(e, 'proposal'))];
  for (const r of refs) {
    if ((amount(r) !== null || r.proposal_read === 'treasury_spend') && !spends.some(s => s.referendum_index === r.index))
      spends.push(item(r, 'referendum_spend'));
  }
  for (const s of spends) {
    const before = s.submitted_block ?? s.decided_block ?? s.payout_block;
    const prior = spends.filter(x => s.beneficiary && x.beneficiary === s.beneficiary && x.payout_block !== null && before !== null && x.payout_block < before);
    s.prior_treasury_count = prior.length;
    s.prior_treasury_raw = sum(prior);
  }
  const ids = new Set([...tracks.keys(), ...referenda.map(r => r.track_id), ...spends.map(s => s.track_id)]);
  const summaries = [...ids].filter(id => id !== null).sort((a, b) => a-b).map(track_id => {
    const meta = tracks.get(track_id), rows = referenda.filter(r => r.track_id === track_id), grants = spends.filter(x => x.track_id === track_id);
    return {
      track_id, name: meta?.name ?? 'unavailable', max_spend_raw: raw(meta?.max_spend_raw),
      decision_period: meta?.decision_period ?? rows.find(r => r.decision_period !== null)?.decision_period ?? null,
      confirm_period: meta?.confirm_period ?? null, referendum_count: rows.length,
      ongoing_count: rows.filter(r => r.state === 'ongoing').length, spend_count: grants.length,
      paid_raw: sum(grants.filter(s => s.status === 'paid')),
    };
  });
  const queued = spends.filter(s => s.kind === 'proposal' && s.status === 'approved' && (!t?.approval_indices || approvals.has(s.index)));
  const asks = spends.filter(s => s.status === 'deciding');
  const queuedCount = t?.approvals ?? t?.approval_indices?.length ?? queued.length;
  if (spends.some(s => s.status === 'unknown' || s.status === 'paid' && s.payout_block === null))
    limitations.push('A payment state or approval alone cannot establish a payout block. Unknown statuses are retained.');
  return {
    schema_version: 1 as const, capture_id: capture.id, captured_at: capture.captured_at, finalized_block,
    account: t?.account ?? null, account_read: t?.account_read ?? 'unavailable', free_raw,
    queued_approvals_count: queuedCount, queued_approvals_raw: queued.length === queuedCount && (t?.approvals != null || t?.proposals) ? total(queued) : null,
    deciding_asks_count: asks.length, deciding_asks_raw: !gov?.referenda || unread.some(r => r.state === 'ongoing') ? null : total(asks),
    proposal_count: t?.proposal_count ?? t?.proposals?.length ?? 0, spend_count: t?.spend_count ?? null,
    tracks: summaries, referenda, spends, limitations,
  };
}

export type TreasuryPayload = ReturnType<typeof deriveTreasury>;
export type TreasurySpendItem = TreasuryPayload['spends'][number];
export type ReferendumSummary = TreasuryPayload['referenda'][number];
export type TreasuryTrackSummary = TreasuryPayload['tracks'][number];

export function referendumIndex(value: string) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new ApiProblem(400, 'invalid-request', 'Invalid referendum index.');
  return Number(value);
}

export function findGrant(payload: TreasuryPayload, key: string) {
  // Numeric aliases prefer the pallet spend, then a proposal, then a referendum request.
  return payload.spends.find(s => s.id === key || (/^\d+$/.test(key) && s.index === Number(key)));
}

function observe(db: Database.Database, payload: TreasuryPayload, data: TreasurySnapshot, grant: TreasurySpendItem, timeline: TimelineEvent[]) {
  const block = grant.payout_block;
  if (block === null || payload.finalized_block === null || block > payload.finalized_block) return;
  const entries = grant.kind === 'proposal' ? data.chain?.treasury?.proposals : data.chain?.treasury?.spends;
  const at = grant.kind === 'referendum_spend' ? data.chain?.governance?.referenda?.find(e => e.index === grant.index)?.payout_at
    : entries?.find(e => e.index === grant.index)?.payout_at;
  const end = Date.parse(payload.captured_at);
  const paid = at && Number.isFinite(Date.parse(at)) ? Date.parse(at) : null;
  timeline.push({ kind: 'payout', block, ts: paid === null ? null : new Date(paid).toISOString(), label: 'Payout recorded', detail: grant.beneficiary ?? 'Beneficiary unavailable' });
  if (!grant.declared_programs.length) return;
  const observed: Observed = {
    days_since_payout: paid === null || paid > end ? null : Math.floor((end - paid) / 86400000),
    program_events: 0, messages_to_declared_programs: 0, beneficiary_nonce_delta: null, last_activity_block: null,
  };
  for (const id of grant.declared_programs) {
    const program = data.programs?.[id], registered = program?.registered_at, height = program?.registered_block ?? null;
    if (registered != null && registered < end && (height !== null ? height > block && height <= payload.finalized_block : paid !== null && registered > paid)) {
      observed.program_events++;
      if (height !== null) observed.last_activity_block = Math.max(height, observed.last_activity_block ?? 0);
      timeline.push({ kind: 'program_event', block: height, ts: new Date(registered).toISOString(), label: 'Declared program registered', detail: id, explorer_ref: '/programs/' + id });
    }
    const last = db.prepare(`SELECT id,block,ts,count(*) OVER () AS n FROM explorer_records
      WHERE capture_id=? AND kind='interaction' AND recipient=? AND block>? AND block<=? AND ts<?
        AND coalesce(json_extract(body_json,'$.hidden'),0)=0 AND coalesce(json_extract(body_json,'$.tombstoned'),0)=0
      ORDER BY block DESC,ts DESC,id LIMIT 1`).get(payload.capture_id, id, block, payload.finalized_block, end) as { id: string; block: number; ts: number; n: number } | undefined;
    if (last) {
      observed.messages_to_declared_programs += last.n;
      observed.last_activity_block = Math.max(last.block, observed.last_activity_block ?? 0);
      timeline.push({ kind: 'message', block: last.block, ts: new Date(last.ts).toISOString(), label: 'Latest message to declared program', detail: id, explorer_ref: '/interactions/' + encodeURIComponent(last.id) });
    }
  }
  grant.post_payout_observed = observed;
}

export function treasuryRecord(db: Database.Database, capture: Capture & { derived_json: string }, declarations: Declaration[]) {
  const data: TreasurySnapshot = JSON.parse(capture.derived_json);
  const payload = deriveTreasury(capture, data);
  const { schema_version, capture_id, captured_at, finalized_block, limitations } = payload;
  const header = { schema_version, capture_id, captured_at, finalized_block, limitations };
  const timelines = new Map<string, TimelineEvent[]>();
  let hasUnverifiedDeclaration = false;
  for (const grant of payload.spends) {
    const timeline: TimelineEvent[] = [];
    timelines.set(grant.id, timeline);
    if (grant.submitted_block !== null) timeline.push({ kind: 'submitted', block: grant.submitted_block, ts: null, label: 'Submitted', detail: grant.title ?? grant.id });
    if (grant.decided_block !== null) timeline.push({ kind: 'decided', block: grant.decided_block, ts: null, label: 'Decision recorded', detail: payload.referenda.find(r => r.index === grant.referendum_index)?.state ?? grant.id });
    const declaration = declarations.find(d => Date.parse(d.declared_at) <= Date.parse(captured_at)
      && (d.spend_id == null || d.spend_id === grant.id) && (d.referendum_index == null || d.referendum_index === grant.referendum_index));
    if (declaration) {
      const { declared_programs, declared_repo, declared_url, declared_at } = declaration;
      const grantBeneficiary = grant.beneficiary ? normalizeAccountHex(grant.beneficiary) : null;
      const signerHex = declaration.signer_hex ?? (declaration.beneficiary ? normalizeAccountHex(declaration.beneficiary) : null);
      const sigStatus = declaration.signature_status ?? 'unverified';
      const matchesBeneficiary = !grantBeneficiary || !signerHex || grantBeneficiary === signerHex;
      const declaration_verified = sigStatus === 'verified' && matchesBeneficiary;
      if (!declaration_verified) hasUnverifiedDeclaration = true;
      Object.assign(grant, {
        declared_programs,
        declared_repo,
        declared_url,
        declaration_verified,
        declaration_signature_status: sigStatus,
      });
      timeline.push({
        kind: 'declaration',
        block: null,
        ts: declared_at,
        label: declaration_verified ? 'Verified grantee declaration' : 'Grantee declaration',
        detail: [...declared_programs, declared_repo, declared_url].filter(Boolean).join(' · '),
      });
    }
    observe(db, payload, data, grant, timeline);
    timeline.sort((a,b) => a.block !== null && b.block !== null ? a.block - b.block : a.ts && b.ts ? Date.parse(a.ts) - Date.parse(b.ts) : 0);
  }
  if (hasUnverifiedDeclaration) limitations.push(
    'Program and link declarations are unverified. Activity counts cover only dated registrations and visible messages to declared programs after a recorded payout. The timeline shows the latest message per program. Beneficiary nonce changes are unavailable.',
  );
  return {
    payload,
    referendum(index: number) {
      const referendum = payload.referenda.find(r => r.index === index);
      if (!referendum) throw new ApiProblem(404, 'not-found', 'No such referendum in this capture.');
      return { ...header, treasury_free_raw: payload.free_raw, referendum, spend: payload.spends.find(s => s.referendum_index === index) ?? null };
    },
    grant(key: string) {
      const grant = findGrant(payload, key);
      if (!grant) throw new ApiProblem(404, 'not-found', 'No such grant in this capture.');
      return { ...header, grant, referendum: payload.referenda.find(r => r.index === grant.referendum_index) ?? null, timeline: timelines.get(grant.id)! };
    },
  };
}
