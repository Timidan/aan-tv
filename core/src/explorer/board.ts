import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { compareText } from '../evidence/canonical.js';
import { readWatchlist, type WatchEntry } from './listings.js';
import { readDeclarations, treasuryRecord, type TreasurySnapshot } from './treasury.js';

type Capture = { id: string; captured_at: string; derived_json: string };
type Program = {
  handle?: string; registered_at?: number;
  onchain?: { program_read?: string; program?: string | null; account_read?: string; free_raw?: string | null };
  daily?: Record<string, number>; interactions_in?: { current: number; previous: number };
  callers?: { same_owner: boolean; last_ts: number }[];
  unique_callers_current?: number; non_owner_callers_current?: number; last_interaction?: { ts: number };
};
type Snapshot = TreasurySnapshot & {
  programs: Record<string, Program>; watchlist?: (WatchEntry & Program)[];
  chain?: { runtime?: { spec_version: number }; bridge?: { queue_length: number; message_nonce: string } };
  vara_eth?: { available: boolean; paused?: boolean; router?: string; last_batch_ms?: number; last_batch_hash?: string;
    days_since_last_batch?: number; programs?: number; validators?: number; block?: { number: number } };
};
type Wire = { lane: 'ecosystem' | 'agents' | 'vara_eth' | 'treasury'; kind: string; at: string; title: string; href: string; block: number | null };
const DAY = 86400000;
const delta = (a?: number, b?: number) => a == null || b == null ? null : a - b;

export async function activityBoard(db: Database.Database, root: string, capture: Capture, number: number | null) {
  const data: Snapshot = JSON.parse(capture.derived_json);
  const end = Date.parse(capture.captured_at), start = end - DAY * 14;
  const prior = db.prepare('SELECT id, captured_at, derived_json FROM explorer_captures WHERE id=(SELECT id FROM explorer_captures WHERE captured_at < ? ORDER BY captured_at DESC, id DESC LIMIT 1)')
    .get(capture.captured_at) as Capture | undefined;
  const before: Snapshot | undefined = prior && JSON.parse(prior.derived_json);
  const [watch, declarations] = await Promise.all([
    data.watchlist ?? readWatchlist(join(root, 'watchlist.json')), readDeclarations(join(root, 'declarations.json')),
  ]);
  const t = treasuryRecord(db, capture, declarations).payload;
  const old = prior && treasuryRecord(db, prior, declarations).payload;
  const wire: Wire[] = [];
  function event(lane: Wire['lane'], kind: string, title: string, href: string, block: number | null = null, at = end) {
    wire.push({ lane, kind, title, href, block, at: new Date(at).toISOString() });
  }
  const dates = Array.from({ length: 14 }, (_, i) => new Date(end - 1 - (13 - i) * DAY).toISOString().slice(0, 10));
  // Only two timestamped messages can establish a return. Daily buckets cannot prove a 168-hour gap.
  const messages = db.prepare(`SELECT id,recipient,actor,ts,block FROM explorer_records
    WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<?
    AND coalesce(json_extract(body_json,'$.hidden'),0)=0 AND coalesce(json_extract(body_json,'$.tombstoned'),0)=0
    ORDER BY ts,id`).all(capture.id, start, end) as { id: string; recipient: string; actor: string; ts: number; block: number | null }[];
  const previous = db.prepare(`SELECT ts FROM explorer_records WHERE capture_id=? AND kind='interaction' AND recipient=? AND ts<?
    AND coalesce(json_extract(body_json,'$.hidden'),0)=0 AND coalesce(json_extract(body_json,'$.tombstoned'),0)=0
    ORDER BY ts DESC LIMIT 1`);
  const byProgram = new Map<string, typeof messages>();
  for (const m of messages) {
    if (!byProgram.has(m.recipient)) byProgram.set(m.recipient, []);
    byProgram.get(m.recipient)!.push(m);
  }
  function row(id: string, name: string, p: Program, lane: 'agents' | 'ecosystem') {
    const observed = byProgram.get(id) ?? [];
    const count = p.interactions_in?.current ?? (observed.length || null);
    const last = p.last_interaction?.ts ?? observed.at(-1)?.ts;
    const quiet_days = last == null ? null : Math.floor((end - last) / DAY);
    let woke = false;
    if (observed.length) {
      let prev = (previous.get(capture.id, id, start) as { ts: number } | undefined)?.ts;
      for (const m of observed) {
        if (prev != null && m.ts - prev >= 7 * DAY) {
          woke = true;
          event(lane, 'wake', name + ' received a message after ' + Math.floor((m.ts - prev) / DAY) + ' quiet days',
            '/interactions/' + encodeURIComponent(m.id), m.block, m.ts);
        }
        prev = m.ts;
      }
    }
    const chain = p.onchain;
    const daily = p.daily;
    const nonOwner = p.non_owner_callers_current ?? (p.callers?.every(c => typeof c.same_owner === 'boolean' && Number.isFinite(c.last_ts))
      ? p.callers.filter(c => !c.same_owner && c.last_ts >= start && c.last_ts < end).length : null);
    return {
      id, name, messages_14d: count, previous_14d: p.interactions_in?.previous ?? null,
      distinct_senders: p.unique_callers_current ?? (observed.length ? new Set(observed.map(m => m.actor)).size : null),
      non_owner_callers: nonOwner,
      daily: daily ? dates.map(d => daily[d] ?? 0) : observed.length ? dates.map(d => observed.filter(m => new Date(m.ts).toISOString().startsWith(d)).length) : null,
      status: count === null ? 'unavailable' : woke ? 'woke up' : count > 0 ? 'active' : 'quiet', quiet_days,
      storage: chain?.program_read === 'ok' ? chain.program ?? 'unavailable' : chain?.program_read === 'absent' ? 'absent' : 'unavailable',
      account_read: chain?.account_read ?? 'unavailable', free_raw: chain?.account_read === 'ok' ? chain.free_raw ?? null : null,
      explorer: 'https://explorer.vara.network/account/' + id,
      idea: 'https://idea.gear-tech.io/programs/' + id + '?node=wss%3A%2F%2Frpc.vara.network',
    };
  }
  const agents = Object.entries(data.programs ?? {}).map(([id, p]) => {
    const name = p.handle || id;
    if (p.registered_at != null && p.registered_at >= start && p.registered_at < end)
      event('agents', 'registration', name + ' registered', '/programs/' + id, null, p.registered_at);
    return { ...row(id, name, p, 'agents'), category: 'agent', registered_at: p.registered_at ?? null };
  }).sort((a, b) =>
    (b.messages_14d ?? -1) - (a.messages_14d ?? -1)
    || Number(b.storage === 'Active') - Number(a.storage === 'Active')
    || (a.quiet_days ?? Number.MAX_SAFE_INTEGER) - (b.quiet_days ?? Number.MAX_SAFE_INTEGER)
    || (b.registered_at ?? -1) - (a.registered_at ?? -1)
    || compareText(a.id, b.id));
  const ecosystem = watch.filter(w => !data.programs?.[w.id] && (!w.added_at || Date.parse(w.added_at) <= end)).map(w => {
    const item = row(w.id, w.name, w as Program, 'ecosystem');
    const added = w.added_at ? Date.parse(w.added_at) : null;
    if ((added !== null && added >= start) || (added === null && before && data.watchlist && !before.watchlist?.some(x => x.id === w.id)))
      event('ecosystem', 'listed', w.name + ' added to the watchlist', item.idea, null, added ?? end);
    return { ...item, category: w.category, repo: w.repo ?? null, url: w.url ?? null,
      source: w.source ?? 'operator', referendum_index: w.referendum_index ?? null, added_at: w.added_at ?? null };
  });

  const eth = data.vara_eth?.available ? data.vara_eth : null;
  const prev = before?.vara_eth?.available ? before.vara_eth : null;
  const bridge = data.chain?.bridge, oldBridge = before?.chain?.bridge;
  const vara_eth = {
    available: !!eth, router: eth?.router ?? null, paused: eth?.paused ?? null, ethereum_block: eth?.block?.number ?? null,
    last_batch_ms: eth?.last_batch_ms ?? null, last_batch_hash: eth?.last_batch_hash ?? null, days_since_last_batch: eth?.days_since_last_batch ?? null,
    programs: eth?.programs ?? null, validators: eth?.validators ?? null,
    queue_length: bridge?.queue_length ?? null, message_nonce: bridge?.message_nonce ?? null,
    delta: prior ? { programs: delta(eth?.programs, prev?.programs), validators: delta(eth?.validators, prev?.validators),
      last_batch_ms: delta(eth?.last_batch_ms, prev?.last_batch_ms), queue_length: delta(bridge?.queue_length, oldBridge?.queue_length),
      message_nonce: bridge?.message_nonce != null && oldBridge?.message_nonce != null ? String(BigInt(bridge.message_nonce) - BigInt(oldBridge.message_nonce)) : null } : null,
  };
  if (eth && prev && ((eth.last_batch_hash && prev.last_batch_hash && eth.last_batch_hash !== prev.last_batch_hash)
      || (eth.last_batch_ms != null && prev.last_batch_ms != null && eth.last_batch_ms !== prev.last_batch_ms)))
    event('vara_eth', 'batch', 'Vara.eth Router reported a different committed batch', '/chain#vara-eth', eth.block?.number ?? null);
  const spec = data.chain?.runtime?.spec_version, oldSpec = before?.chain?.runtime?.spec_version;
  if (spec != null && oldSpec != null && spec !== oldSpec)
    event('ecosystem', 'runtime', 'Vara runtime changed from ' + oldSpec + ' to ' + spec, '/chain', t.finalized_block);
  for (const ref of t.referenda) {
    const was = old?.referenda.find(r => r.index === ref.index);
    const href = '/referenda/' + ref.index, title = 'Referendum #' + ref.index;
    const count = before?.chain?.governance?.referendum_count;
    if (!was && ((count != null && ref.index >= count) || (old?.finalized_block != null && ref.submitted_block != null && ref.submitted_block > old.finalized_block)))
      event('treasury', 'opened', title + ' opened', href, ref.submitted_block);
    if ((was?.state === 'ongoing' || (old?.finalized_block != null && ref.decided_block != null && ref.decided_block > old.finalized_block))
        && !['ongoing','unavailable','unknown'].includes(ref.state))
      event('treasury', 'decided', title + ' closed · ' + ref.state, href, ref.decided_block);
  }
  const funded = t.spends.filter(s => s.payout_block != null && t.finalized_block != null && s.payout_block <= t.finalized_block);
  for (const s of funded) {
    const was = old?.spends.find(x => x.id === s.id);
    const href = '/grants/' + s.id, title = s.referendum_index == null ? s.id : 'Referendum #' + s.referendum_index;
    if (old?.finalized_block != null && s.payout_block! > old.finalized_block && was?.payout_block == null)
      event('treasury', 'paid', title + ' · payout recorded', href, s.payout_block);
    const o = s.post_payout_observed, priorObs = was?.post_payout_observed;
    if (old && o && (o.messages_to_declared_programs > (priorObs?.messages_to_declared_programs ?? 0) || o.program_events > (priorObs?.program_events ?? 0)))
      event('treasury', 'post_payout', title + ' · activity observed on a declared program after payout', href, o.last_activity_block);
  }
  // Multiple changes may first be seen in one capture. Order Vara events by block within that observation.
  wire.sort((a,b) => compareText(b.at, a.at)
    || Number(a.lane === 'vara_eth') - Number(b.lane === 'vara_eth')
    || (b.block ?? -1) - (a.block ?? -1) || compareText(a.href,b.href) || compareText(a.kind,b.kind));
  const limitations = [
    'Message counts cover the AAN indexer only. Outside the registry, missing coverage is unavailable. A storage entry does not establish usage.',
    'Strips show 14 UTC dates, including the partial last date. Totals use rolling 14-day windows. Wake-ups require two messages at least seven days apart.',
    'Non-owner callers require a captured owner relationship. Missing relationships are unavailable.',
    'Wire dates are observation times for changes between captures. Registrations, listings and messages use their recorded times.',
    ...t.limitations,
  ];
  if (!prior) limitations.push('Previous capture unavailable. Changes between captures cannot be established.');
  if (!eth) limitations.push('Ethereum Router read unavailable. Bridge storage is read separately on Vara.');
  if (!data.watchlist && watch.length) limitations.push('Watchlist supplied after capture. Uncaptured storage and accounts are unavailable.');
  // An unindexed declared program can have positive evidence, but no row is not a measured zero.
  for (const grant of funded) {
    const o = grant.post_payout_observed;
    if (o && !o.program_events && !o.messages_to_declared_programs && grant.declared_programs.some(id => !data.programs[id])) {
      grant.post_payout_observed = null;
    }
  }
  const recordedPayments = data.chain?.treasury?.spends == null && !funded.length ? null : funded;
  const deciding = t.deciding_asks_raw == null && !t.deciding_asks_count ? null : t.deciding_asks_count;
  return {
    schema_version: 1, capture_id: capture.id, captured_at: capture.captured_at, edition_number: number, finalized_block: t.finalized_block,
    previous_capture: prior ? { id: prior.id, captured_at: prior.captured_at } : null, dates,
    ecosystem, agents, vara_eth,
    treasury: { free_raw: t.free_raw, deciding_asks_count: deciding, deciding_asks_raw: t.deciding_asks_raw,
      funded_spends: recordedPayments,
      referenda: t.referenda, spends: t.spends },
    counts: { ecosystem: ecosystem.length, agents: agents.length, active_agents: agents.some(a => a.messages_14d == null) ? null : agents.filter(a => a.messages_14d).length,
      deciding_asks: deciding, funded_spends: recordedPayments?.length ?? null, wire: wire.length },
    wire, limitations,
  };
}
export type Board = Awaited<ReturnType<typeof activityBoard>>;
