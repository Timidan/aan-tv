import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';

import { stringQuery } from '../api/routes/shared.js';
import { OF_ADDRESS, idOf, rangeOf, snapshot } from './messages-routes.js';
import { labelsIn } from './names.js';
import { kept, type Range } from './store.js';
import type { Hex, Pair, PairParty, Pairs } from './types.js';

const BINS = 120, MOST = 2_000;

/** Who sent what to whom in one stretch, counted as /stretch counts: every message but a program's own events. */
function pairs(db: Database.Database, query: Record<string, string>): Pairs {
  const { from, to, size, from_ts, to_ts } = rangeOf(db, query), pace = (to_ts - from_ts) / size;
  const count = Math.min(BINS, size), edge = (index: number) => from + Math.ceil(index * size / count), time = (block: number) => Math.round(from_ts + (block - from) * pace);
  const bins = Array.from({ length: count }, (_, index) => {
    const a = edge(index), b = edge(index + 1) - 1;
    return { from_block: a, to_block: b, from_ts: time(a), to_ts: time(b + 1) };
  });

  const who = query.who === undefined ? undefined : idOf(query.who, 'who');
  const rows = db.prepare(`SELECT block, id, outcome, entry, sender, recipient, idx FROM ${who ? OF_ADDRESS : 'messages'} WHERE block BETWEEN @from AND @to AND entry <> 'event' ORDER BY block DESC, idx DESC`)
    .raw().iterate({ from, to, ...(who && { address: who }) }) as IterableIterator<[block: number, id: Hex, outcome: string, entry: string, sender: Hex, recipient: Hex]>;
  const found = new Map<string, Pair>(), parties = new Map<Hex, PairParty>();
  const party = (id: Hex, kind: PairParty['kind']) => {
    let known = parties.get(id);
    if (!known) parties.set(id, known = { id, label: null, kind, sent: 0, got: 0 });
    return known;
  };
  let total = 0;
  for (const [block, id, outcome, entry, sender, recipient] of rows) {
    const key = sender + recipient, bin = Math.floor((block - from) * count / size), failed = outcome === 'failed' || outcome === 'not_run';
    let pair = found.get(key);
    if (!pair) found.set(key, pair = { from: sender, to: recipient, count: 0, answered: 0, failed: 0, open: 0, last_block: block, last_id: id, bins: [] });
    let at = pair.bins.at(-1);
    if (at?.[0] !== bin) pair.bins.push(at = [bin, 0, 0]);
    at[1] += 1; pair.count += 1; total += 1;
    if (failed) { at[2] += 1; pair.failed += 1; }
    else if (outcome === 'answered') pair.answered += 1;
    else if (outcome === 'waiting' || outcome === 'queued') pair.open += 1;
    party(sender, entry === 'sent' ? 'program' : 'wallet').sent += 1;
    party(recipient, entry === 'sent' ? 'wallet' : 'program').got += 1;
  }
  const list = [...found.values()].sort((a, b) => b.count - a.count || b.last_block - a.last_block).slice(0, MOST);
  const labelOf = labelsIn(db), named = new Set(list.flatMap((pair) => [pair.from, pair.to]));
  return {
    from_block: from, to_block: to, from_ts, to_ts, total, bins, pair_count: found.size, pairs: list,
    read: db.prepare('SELECT max(from_block, @from) AS from_block, min(to_block, @to) AS to_block FROM ranges WHERE to_block >= @from AND from_block <= @to ORDER BY 1').all({ from, to }) as Range[],
    rev: db.prepare('SELECT rev FROM counter').pluck().get() as number,
    parties: [...parties.values()].filter(({ id }) => named.has(id)).map((one) => ({ ...one, label: labelOf(one.id) })),
    sender_count: [...parties.values()].filter((one) => one.sent).length, recipient_count: [...parties.values()].filter((one) => one.got).length,
  };
}

export function registerPairs(server: FastifyInstance, db: Database.Database): void {
  server.get('/v1/live/pairs', (request, reply) => {
    const query = stringQuery(request, new Set(['days', 'from', 'to', 'who']));
    return snapshot(reply, kept(db, 'pairs ' + JSON.stringify(query), () => pairs(db, query)));
  });
}
