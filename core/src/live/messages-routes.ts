import type Database from 'better-sqlite3';
import type { FastifyInstance, FastifyReply } from 'fastify';

import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';
import { methodOf, plainText } from './decode.js';
import type { Head } from './ingest.js';
import { labelsIn } from './names.js';
import { accountOf } from './state/rpc.js';
import { back, blockMs, daysBack, factOf, getFact, kept, timeAt, type Range } from './store.js';
import type { Activity, Hex, LiveMessage, LiveMessageDetail, LiveStatus, Party, Rows, Stretch } from './types.js';

/** Rows read with these columns are the wire shapes. */
export const MESSAGE = 'rev, id, block, ts, sender AS "from", recipient AS "to", entry, method, outcome, reason, value, payload_size, end_block, waits, parent';
export const ACTIVITY = 'rev, block, ts, kind, title, who, other, value, href';

const BLOCKS_A_DAY = 28_800;
const WIDEST = 31 * BLOCKS_A_DAY; // blocks that one count goes over
export const MOST = 200; // rows of one kind in one answer
const STALE_MS = 120_000;
const OUTCOMES = ['answered', 'done', 'failed', 'not_run', 'waiting', 'queued', 'sent'];
const ENTRIES = ['init', 'handle', 'reply', 'sent', 'event'];
const KINDS = ['program_created', 'program_ended', 'code_uploaded', 'voucher', 'bridge', 'referendum', 'treasury', 'staking', 'runtime'];
const FILTERS = {
  sender: 'sender = @sender',
  recipient: 'recipient = @recipient',
  address: '(+sender = @address OR +recipient = @address)',
  not: '(sender <> @not AND recipient <> @not)',
  who: '(who = @who OR other = @who)',
};

/** The messages of @address, each side from its own index: for an OR, SQLite would visit every row. It merges the sides in order only for a query that returns block and idx. */
export const OF_ADDRESS = `(${['sender = @address', 'recipient = @address AND sender <> @address'].map((side) => `SELECT id, block, idx, ts, entry, outcome, sender, recipient, method FROM messages WHERE ${side}`).join(' UNION ALL ')})`;

type Query = Record<string, string>;
type Values = Record<string, string | number>;

export const refuse = (detail: string) => new ApiProblem(400, 'invalid-request', detail);

export function whole(query: Query, name: string, least = 0, most = Number.MAX_SAFE_INTEGER): number | undefined {
  const text = query[name];
  if (text === undefined) return undefined;
  if (!/^\d{1,16}$/.test(text) || Number(text) < least || Number(text) > most) throw refuse(`${name} must be a whole number from ${least} to ${most}.`);
  return Number(text);
}

const HEX = /^0x[0-9a-f]{64}$/i, SS58 = /^[1-9A-HJ-NP-Za-km-z]{46,50}$/;
/** The account a text names, in either way of writing one. */
export const accountIn = (text: string): Hex | null => HEX.test(text) ? text.toLowerCase() : SS58.test(text) ? accountOf(text) : null;

export function idOf(text: string, name: string): Hex {
  const id = accountIn(text);
  if (!id) throw refuse(`${name} must be 0x and 64 hex digits, or a valid SS58 address.`);
  return id;
}

function oneOf(query: Query, name: string, allowed: string[]): string | undefined {
  if (query[name] !== undefined && !allowed.includes(query[name])) throw refuse(`${name} must be one of ${allowed.join(', ')}.`);
  return query[name];
}

/** The parties and the kind of message a request asks for. A program's own events are only counted when they are. */
export function parties(query: Query, entries = false): { where: string[]; values: Values } {
  const entry = entries && oneOf(query, 'entry', ENTRIES), where = entry ? ['entry = @entry'] : entries ? ["entry <> 'event'"] : [], values: Values = entry ? { entry } : {};
  for (const [name, sql] of Object.entries(FILTERS)) if (query[name] !== undefined) {
    where.push(sql);
    values[name] = idOf(query[name], name);
  }
  return { where, values };
}

export const snapshot = (reply: FastifyReply, value: unknown) => reply.header('cache-control', 'public, max-age=3').send(value);

const unread = (what = 'No block has been read yet.') => new ApiProblem(503, 'source-unavailable', what);
const readIn = (db: Database.Database, from: number, to: number) => db.prepare('SELECT max(from_block, @from) AS from_block, min(to_block, @to) AS to_block FROM ranges WHERE to_block >= @from AND from_block <= @to ORDER BY 1').all({ from, to }) as Range[];

/** One page: newest first or, with `after`, everything inserted or changed since that rev, oldest change first. */
function page<T extends { rev: number }>(db: Database.Database, table: 'messages' | 'activity', columns: string, query: Query, where: string[], values: Values): Rows<T> {
  const limit = whole(query, 'limit', 1, 200) ?? 50;
  const before = whole(query, 'before'), after = whole(query, 'after'), from = whole(query, 'from'), to = whole(query, 'to');
  if (before !== undefined && after !== undefined) throw refuse('Use before or after, not both.');
  if (from !== undefined && to !== undefined && from > to) throw refuse('from cannot be above to.');
  const { first, head } = db.prepare('SELECT min(from_block) AS first, max(to_block) AS head FROM ranges').get() as { first: number | null; head: number | null };
  if (head === null) throw unread();
  const all = [...where, ...(from === undefined ? [] : ['block >= @from']), ...(to === undefined ? [] : ['block <= @to'])];
  const some = [...all, ...(before === undefined ? [] : ['(block, idx) < (@before_block, @before_idx)']), ...(after === undefined ? [] : ['rev > @after'])];
  const counted = { ...values, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
  const bound = { ...counted, limit: limit + 1, ...(before === undefined ? {} : { before_block: Math.floor(before / 100_000), before_idx: before % 100_000 }), ...(after === undefined ? {} : { after }) };
  const clause = (list: string[]) => list.length ? 'WHERE ' + list.join(' AND ') : '';
  const key = table === 'messages' ? 'id' : 'rev', order = after === undefined ? 'block DESC, idx DESC' : 'rev';
  const source = query.address === undefined ? table : OF_ADDRESS;
  const items = db.prepare(`WITH picked AS MATERIALIZED (SELECT ${after === undefined ? `${key}, block, idx FROM ${source}` : `${key} FROM ${table}`} ${clause(some)} ORDER BY ${order} LIMIT @limit) SELECT ${columns} FROM ${table} WHERE ${key} IN (SELECT ${key} FROM picked) ORDER BY ${order}`).all(bound) as T[];
  const more = items.length > limit;
  if (more) items.pop();
  const next = !more ? null : after !== undefined ? items.at(-1)!.rev : db.prepare(`SELECT block * 100000 + idx FROM ${table} WHERE rev = ?`).pluck().get(items.at(-1)!.rev) as number;
  const countable = table === 'activity' || ['sender', 'recipient', 'address'].some((side) => query[side]) || Math.min(to ?? head, head) - Math.max(from ?? 0, first!) < WIDEST;
  const total = !countable ? null : kept(db, `total ${source} ${clause(all)} ${JSON.stringify(counted)}`, () => db.prepare(`SELECT count(*) FROM ${source} ${clause(all)}`).pluck().get(counted) as number);
  return { items, next, total, rev: db.prepare('SELECT rev FROM counter').pluck().get() as number, read: readIn(db, from ?? 0, to ?? head) };
}

/** Messages as a page. A program's own events come only when asked for. */
export function messages(db: Database.Database, query: Query): Rows<LiveMessage> {
  const { where, values } = parties(query, true), outcome = oneOf(query, 'outcome', OUTCOMES);
  if (outcome) where.push('outcome = @outcome');
  if (query.method) where.push('method = @method'); // alone it goes over the whole index of messages, about 20 ms for each 100,000 of them
  return page<LiveMessage>(db, 'messages', MESSAGE, query, where, { ...values, ...(outcome && { outcome }), ...(query.method && { method: query.method }) });
}

function status(db: Database.Database): LiveStatus {
  const read = db.prepare('SELECT * FROM ranges ORDER BY from_block').all() as Range[];
  const first = read[0]?.from_block ?? null, head = read.at(-1)?.to_block ?? null;
  const head_ts = head === null ? null : timeAt(db, head), state = getFact<Head>(db, 'head')?.value;
  const facts = db.prepare("SELECT key FROM facts WHERE key <> 'head' AND key NOT GLOB 'voters:*'").pluck().all() as string[];
  return {
    head, head_ts, first, first_ts: first === null ? null : timeAt(db, first), read,
    gear_lag: state?.gear_lag ?? null, spec_version: state?.spec_version ?? null,
    block_ms: head === null ? null : Math.round(blockMs(db)),
    messages: kept(db, 'messages', () => db.prepare("SELECT count(*) FROM messages WHERE entry <> 'event'").pluck().get() as number),
    stale: head_ts === null || Date.now() - head_ts > STALE_MS,
    facts: Object.fromEntries(facts.map((key) => { const { read_at, block, ok, error } = factOf(db, key)!; return [key, { read_at, block, ok, error }]; })),
  };
}

/** The blocks a question is about: the last `days` up to the newest block that was read, one `day` in UTC, or `from` and `to`. */
export function rangeOf(db: Database.Database, query: Query): { from: number; to: number; size: number; from_ts: number; to_ts: number } {
  const head = db.prepare('SELECT max(to_block) FROM ranges').pluck().get() as number | null;
  if (head === null) throw unread();
  const days = whole(query, 'days', 1, 30), day = query.day === undefined ? null : Date.parse(query.day);
  if (day !== null && (!/^\d{4}-\d\d-\d\d$/.test(query.day!) || Number.isNaN(day) || new Date(day).toISOString().slice(0, 10) !== query.day)) throw refuse('day must be a date in UTC, like 2026-12-21.');
  if ([query.days, query.day, query.from ?? query.to].filter((one) => one !== undefined).length > 1) throw refuse('Use one of days, day, or from and to.');
  const firstAt = (ts: number) => back(db, head, (timeAt(db, head) ?? 0) - ts + 1); // the first block made at that moment or later
  const to = day === null ? whole(query, 'to') ?? head : Math.min(head, firstAt(day + 86_400_000) - 1), from = day === null ? whole(query, 'from') ?? daysBack(db, Math.min(to, head), days ?? 1) : firstAt(day), size = to - from + 1;
  if (from > head || (day !== null && day > (timeAt(db, head) ?? 0))) throw refuse(`${day === null ? 'from' : 'day'} is past the newest block that was read, ${head}.`);
  if (size < 1) throw refuse('from cannot be above to.');
  if (size > WIDEST) throw refuse(`A stretch is at most 31 days, ${WIDEST} blocks.`);
  const from_ts = timeAt(db, from), to_ts = timeAt(db, to);
  if (from_ts === null || to_ts === null) throw unread('It is not known yet when these blocks were made.');
  return { from, to, size, from_ts, to_ts };
}

function stretch(db: Database.Database, query: Query): Stretch {
  const { from, to, size, from_ts, to_ts } = rangeOf(db, query);
  const count = Math.min(whole(query, 'n', 1, 240) ?? 120, size);
  const bins = Array.from({ length: count }, (_, index) => ({
    from_block: from + Math.ceil(index * size / count), to_block: from + Math.ceil((index + 1) * size / count) - 1, ok: 0, failed: 0, open: 0,
  }));
  const { where, values } = parties(query, true);
  const rows = db.prepare(`SELECT block, entry, outcome, sender, recipient, idx FROM ${query.address === undefined ? 'messages' : OF_ADDRESS} WHERE ${['block BETWEEN @from AND @to', ...where].join(' AND ')} ORDER BY block DESC, idx DESC`)
    .raw().iterate({ ...values, from, to }) as IterableIterator<[block: number, entry: string, outcome: string, sender: Hex, recipient: Hex]>;
  const sides = { sender: new Map<Hex, Party>(), recipient: new Map<Hex, Party>() };
  let total = 0;
  const add = (side: Map<Hex, Party>, id: Hex, block: number, kind: Party['kind']) => {
    const party = side.get(id);
    if (party) party.count += 1;
    else side.set(id, { id, count: 1, last_block: block, label: null, kind });
  };
  for (const [block, entry, outcome, sender, recipient] of rows) {
    const bin = bins[Math.floor((block - from) * count / size)]!, sent = entry === 'sent' || entry === 'event';
    bin[outcome === 'failed' || outcome === 'not_run' ? 'failed' : outcome === 'waiting' || outcome === 'queued' ? 'open' : 'ok'] += 1;
    add(sides.sender, sender, block, sent ? 'program' : 'wallet');
    add(sides.recipient, recipient, block, sent ? 'wallet' : 'program');
    total += 1;
  }
  const labelOf = labelsIn(db), named = (side: Map<Hex, Party>) => [...side.values()].slice(0, MOST).map((party) => ({ ...party, label: labelOf(party.id) }));
  return {
    from_block: from, to_block: to, from_ts, to_ts, bins, read: readIn(db, from, to), total,
    senders: named(sides.sender), recipients: named(sides.recipient), sender_count: sides.sender.size, recipient_count: sides.recipient.size,
  };
}

type Step = LiveMessageDetail['steps'][number];
interface Row extends LiveMessage {
  extrinsic: Hex | null; voucher: Hex | null; gas_limit: string | null; payload: Buffer | null; interface: Hex | null; entry_id: number;
  reply_id: Hex | null; reply_code: string; reply_payload: Buffer | null; reply_size: number; reply_value: string;
}

const LABELS: Record<Step['kind'], string> = {
  queued: 'Queued', waited: 'Paused by the program', woken: 'Woken', sent: 'Sent a message', event: 'Published an event',
  expired: 'Expired unread', read: 'Read', replied: 'Replied', done: 'Finished', failed: 'Failed',
};
/** The same for a message that this one sent out. */
const THEIRS: Partial<Record<Step['kind'], string>> = { expired: 'A message it sent expired unread', read: 'A message it sent was read' };
const ENDS: Record<string, Step['kind']> = { answered: 'replied', done: 'done', failed: 'failed', not_run: 'failed' };
const hex = (payload: Buffer | null) => payload && '0x' + payload.toString('hex');
/** A reply as text, when text is what the program sent and not an encoded value that happens to be readable. */
const textOf = (payload: Buffer | null) => !payload || methodOf(payload, 'handle').method || /[^\P{C}\n\r\t]|\ufffd/u.test(payload.toString('utf8')) ? null : plainText(payload);

function detail(db: Database.Database, id: Hex): LiveMessageDetail {
  const find = (column: string) => db.prepare(`SELECT ${MESSAGE}, extrinsic, voucher, gas_limit, payload, interface, entry_id, reply_id, reply_code, reply_payload, reply_size, reply_value FROM messages WHERE ${column} = ?`).get(id) as Row | undefined;
  const row = find('id') ?? find('reply_id');
  if (!row) throw new ApiProblem(404, 'not-found', 'No message with this id is in the blocks that were read.');
  const { payload, interface: iface, entry_id, reply_id, reply_code, reply_payload, reply_size, reply_value, ...message } = row;
  const byProgram = message.entry === 'sent' || message.entry === 'event';
  const steps: Step[] = [{
    block: message.block, ts: message.ts, kind: byProgram ? message.entry as Step['kind'] : 'queued', message: null,
    label: message.entry === 'sent' ? 'Sent' : message.entry === 'event' ? 'Published' : LABELS.queued, detail: byProgram || message.extrinsic ? null : 'Sent by a call the chain had scheduled',
  }];
  const moves = db.prepare(`SELECT s.block, s.idx, b.ts, s.kind, s.message, s.detail FROM steps s JOIN blocks b ON b.block = s.block WHERE s.message = @id AND @entry <> 'event' OR s.message IN (SELECT id FROM messages WHERE parent = @id AND entry = 'sent')
    UNION ALL SELECT block, idx, ts, entry, id, method FROM messages WHERE parent = @id AND entry IN ('sent', 'event') ORDER BY 1, 2`).all({ id: message.id, entry: message.entry }) as Omit<Step, 'label'>[];
  for (const { block, ts, kind, message: about, detail: note } of moves.slice(0, MOST - 2)) {
    const own = about === message.id, label = kind === 'read' && note ? own ? note : 'A message it sent was answered' : (own ? undefined : THEIRS[kind]) ?? LABELS[kind];
    steps.push({ block, ts, kind, message: own ? null : about, label, detail: kind === 'read' ? null : note });
  }
  const end = ENDS[message.outcome];
  if (end) steps.push({ block: message.end_block!, ts: timeAt(db, message.end_block!)!, kind: end, message: null, label: message.outcome === 'not_run' ? 'Not run' : LABELS[end], detail: message.reason });
  const block = db.prepare('SELECT hash, hidden FROM blocks WHERE block = ?').get(message.block) as { hash: Hex; hidden: number };
  const children = db.prepare(`SELECT ${MESSAGE} FROM messages WHERE parent = ? ORDER BY block, idx LIMIT ${MOST}`).all(message.id) as LiveMessage[];
  const code = db.prepare('SELECT code_id FROM interfaces WHERE id = ? ORDER BY code_id = (SELECT code_id FROM programs WHERE id = ?) DESC LIMIT 1').pluck();
  return {
    ...message, block_hash: block.hash, payload: hex(payload), hidden_in_block: block.hidden,
    interface: iface ? { id: iface, entry: entry_id, source_code: message.method === null ? null : (code.get(iface, byProgram ? message.from : message.to) ?? null) as Hex | null } : null,
    reply: reply_id ? { id: reply_id, block: message.end_block!, payload: hex(reply_payload), payload_size: reply_size, text: textOf(reply_payload), value: reply_value, code: reply_code } : null,
    steps: steps.sort((a, b) => a.block - b.block), step_count: moves.length + (end ? 2 : 1),
    children, child_count: children.length < MOST ? children.length : db.prepare('SELECT count(*) FROM messages WHERE parent = ?').pluck().get(message.id) as number,
  };
}

export function registerMessageRoutes(server: FastifyInstance, db: Database.Database): void {
  server.get('/v1/live/status', (request, reply) => {
    stringQuery(request, new Set());
    return snapshot(reply, status(db));
  });

  server.get('/v1/live/messages', (request, reply) => (
    snapshot(reply, messages(db, stringQuery(request, new Set(['from', 'to', 'sender', 'recipient', 'address', 'method', 'outcome', 'entry', 'not', 'limit', 'before', 'after']))))
  ));

  server.get('/v1/live/messages/:id', (request, reply) => {
    stringQuery(request, new Set());
    const { id } = request.params as { id: string };
    if (!HEX.test(id)) throw refuse('A message id must be 0x and 64 hex digits.');
    return snapshot(reply, detail(db, id.toLowerCase()));
  });

  server.get('/v1/live/stretch', (request, reply) => {
    const query = stringQuery(request, new Set(['from', 'to', 'days', 'n', 'sender', 'recipient', 'address', 'not', 'entry']));
    return snapshot(reply, kept(db, 'stretch ' + JSON.stringify(query), () => stretch(db, query)));
  });

  server.get('/v1/live/activity', (request, reply) => {
    const query = stringQuery(request, new Set(['kind', 'who', 'from', 'to', 'limit', 'before', 'after']));
    const { where, values } = parties(query), kind = oneOf(query, 'kind', KINDS);
    if (kind) where.push('kind = @kind');
    return snapshot(reply, page<Activity>(db, 'activity', ACTIVITY, query, where, { ...values, ...(kind && { kind }) }));
  });
}
