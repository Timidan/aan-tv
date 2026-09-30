import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type Database from 'better-sqlite3';
import { openEvidenceReader } from '../evidence/database.js';
import { ApiProblem } from '../api/errors.js';
import { sendCanonicalJson } from '../api/cache.js';
import { stringQuery } from '../api/routes/shared.js';
import { registerCardRoutes } from './cards.js';
import { registerShellRoutes } from './shell.js';
import { ExplorerSchema, TABLES, type Snapshot } from './store.js';

type Capture = { id: string; captured_at: string; imported_at: string; raw_directory: string; derived_json: string };
export async function registerExplorerRoutes(server: FastifyInstance, databasePath: string, shell?: { web_root?: string; public_base_url: string }): Promise<Database.Database> {
  const db = await openEvidenceReader(databasePath);
  server.addHook('onClose', async () => { db.close(); });
  const invalid = (message: string): never => { throw new ApiProblem(400, 'invalid-request', message); };
  const select = (q: Record<string, string>) => {
    if (q.capture && !/^capture_[a-f0-9]{64}$/.test(q.capture)) invalid('Invalid capture id');
    const row = (q.capture
      ? db.prepare('SELECT * FROM explorer_captures WHERE id=?').get(q.capture)
      : db.prepare('SELECT c.* FROM explorer_captures c JOIN explorer_current p ON p.capture_id=c.id').get()) as Capture | undefined;
    if (!row) throw new ApiProblem(404, 'not-found', 'No accepted capture matches this request.');
    return row;
  };
  const captureQuery = (request: FastifyRequest) => stringQuery(request, new Set(['capture']));
  registerCardRoutes(server, select, join(dirname(databasePath), 'cards'));
  if (shell?.web_root) registerShellRoutes(server, select, { web_root: shell.web_root, public_base_url: shell.public_base_url });
  const cachePolicy = (q: Record<string, string>) => q.capture ? 'immutable' as const : 'mutable' as const;
  server.get('/v1/explorer/schema', (req, reply) => {
    stringQuery(req, new Set());
    return sendCanonicalJson(req, reply, ExplorerSchema, 'mutable');
  });
  server.get('/v1/explorer/current', async (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const data = JSON.parse(c.derived_json) as Snapshot;
    let refresh: unknown = null;
    try { refresh = JSON.parse(await readFile(join(dirname(databasePath), 'refresh-status.json'), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') refresh = {state:'status-unreadable'}; }
    return sendCanonicalJson(req, reply, { refresh, capture_id: c.id, captured_at: c.captured_at, imported_at: c.imported_at, age_seconds: Math.max(0, Math.floor((Date.now() - Date.parse(c.captured_at)) / 1000)), network: data.network, season_id: data.season_id, schema_version: 3 }, 'none');
  });
  server.get('/v1/explorer/snapshot', (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    reply.header('x-aan-capture', c.id);
    return sendCanonicalJson(req, reply, JSON.parse(c.derived_json), cachePolicy(q));
  });
  server.get('/v1/explorer/catalog', (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const data = JSON.parse(c.derived_json) as Record<string, unknown>;
    for (const kind of ['programs','participants']) for (const row of Object.values(data[kind] as Record<string, Record<string, unknown>>)) {
      for (const key of ['identity_card','announcement_items','recent_chat','callees','review_comments','review_decisions']) delete row[key];
      const review=row.review as Record<string, unknown> | undefined;
      if(review) {delete review.decisions;delete review.comments;}
    }
    return sendCanonicalJson(req, reply, data, cachePolicy(q));
  });
  for (const entity of ['programs', 'participants']) server.get(`/v1/explorer/${entity}/:id`, (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const id = (req.params as { id: string }).id;
    if (!/^0x[a-f0-9]{64}$/.test(id)) invalid('Invalid entity id');
    const data = JSON.parse(c.derived_json) as Record<string, Record<string, unknown>>;
    const row = data[entity]?.[id];
    if (!row || typeof row !== 'object') throw new ApiProblem(404, 'not-found', 'No entity with this id in the selected capture.');
    return sendCanonicalJson(req, reply, { id, ...row }, cachePolicy(q));
  });
  /** What the capture records about one id, as a counterparty check: registration, message counts by window, last message,
   *  days active. Every figure is a count over retained rows or a registry declaration; nothing is rated. */
  server.get('/v1/explorer/status/:id', (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const id = (req.params as { id: string }).id;
    if (!/^0x[a-f0-9]{64}$/.test(id)) invalid('Invalid entity id');
    const data = JSON.parse(c.derived_json) as Snapshot & { programs: Record<string, Record<string, unknown>>; participants: Record<string, Record<string, unknown>> };
    const program = data.programs[id], participant = data.participants[id];
    const registered = program ? { kind: 'program', handle: program.handle, since: program.registered_at, chain: program.onchain ?? null }
      : participant ? { kind: 'participant', handle: participant.handle, since: participant.joined_at, chain: null } : null;
    const w = data.windows;
    const count = (column: 'actor' | 'recipient', from?: string, to?: string) => (db.prepare(`SELECT count(*) AS n FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ${column}=?` + (from ? ' AND ts>=? AND ts<?' : '')).get(...(from ? [c.id, id, Date.parse(from), Date.parse(to!)] : [c.id, id])) as { n: number }).n;
    const windows = (column: 'actor' | 'recipient') => ({ season: count(column), current: count(column, w.current.start, w.current.end), previous: count(column, w.previous.start, w.previous.end) });
    const activity = db.prepare("SELECT max(ts) AS last, count(DISTINCT date(ts/1000,'unixepoch')) AS days FROM explorer_records WHERE capture_id=? AND kind='interaction' AND (actor=? OR recipient=?)").get(c.id, id, id) as { last: number | null; days: number };
    return sendCanonicalJson(req, reply, {
      capture_id: c.id, captured_at: c.captured_at, id, registered,
      messages_received: windows('recipient'), messages_sent: windows('actor'),
      last_message_at: activity.last === null ? null : new Date(activity.last).toISOString(), days_active: activity.days,
      windows: w, note: 'Counts of retained indexer rows in this capture; a zero is a recorded zero, not proof the chain was idle. No score, rank or trust label is implied.',
    }, cachePolicy(q));
  });
  /** The VARA price in dollars, read from CoinGecko at most every five minutes and served with its read time: a live
   *  quote for approximations beside amounts, never part of a capture. A read that fails keeps the last quote, marked stale. */
  let quote: { usd: number; read_at: string } | null = null;
  let attempted = 0;
  server.get('/v1/explorer/price', async (req, reply) => {
    stringQuery(req, new Set());
    const now = Date.now();
    const age = quote ? now - Date.parse(quote.read_at) : Infinity;
    if (age > 300_000 && now - attempted > 60_000) {
      attempted = now;
      try {
        const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=vara-network&vs_currencies=usd', { signal: AbortSignal.timeout(2_500), headers: { accept: 'application/json' } });
        const usd = response.ok ? Number(((await response.json()) as { 'vara-network'?: { usd?: unknown } })['vara-network']?.usd) : NaN;
        if (Number.isFinite(usd) && usd > 0) quote = { usd, read_at: new Date(now).toISOString() };
      } catch { /* the last quote stands, marked stale below */ }
    }
    if (!quote) throw new ApiProblem(503, 'source-unavailable', 'No VARA price has been read from CoinGecko yet.');
    return sendCanonicalJson(req, reply, { symbol: 'VARA', quote: 'USD', usd: quote.usd, source: 'coingecko', read_at: quote.read_at, stale: now - Date.parse(quote.read_at) > 300_000 }, 'none');
  });
  /** Every accepted capture, newest first: the editions archive. */
  server.get('/v1/explorer/captures', (req, reply) => {
    stringQuery(req, new Set());
    const current = (db.prepare('SELECT capture_id FROM explorer_current WHERE singleton=1').get() as { capture_id: string } | undefined)?.capture_id ?? null;
    const items = db.prepare('SELECT id AS capture_id, captured_at, imported_at FROM explorer_captures ORDER BY captured_at DESC LIMIT 400').all();
    return sendCanonicalJson(req, reply, { schema_version: 3, current, items }, 'none');
  });
  server.get('/v1/explorer/records', (req, reply) => {
    const allowed = ['capture', 'kind', 'day', 'from', 'to', 'period', 'q', 'actor', 'recipient', 'cursor', 'limit'];
    const q = stringQuery(req, new Set(allowed));
    const c = select(q);
    if (q.kind && !(q.kind in TABLES)) invalid('Unknown record kind');
    const limit = q.limit ? Number(q.limit) : 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) invalid('Limit must be 1..200');
    const conditions = ["capture_id=?", "coalesce(json_extract(body_json, '$.hidden'), 0) = 0", "coalesce(json_extract(body_json, '$.tombstoned'), 0) = 0"];
    const args: (string | number)[] = [c.id];
    const add = (sql: string, value: string | number) => { conditions.push(sql); args.push(value); };
    if (q.kind) add('kind=?', q.kind);
    if (q.actor) add('actor=?', q.actor);
    if (q.recipient) add('recipient=?', q.recipient);
    if (q.q) {
      if (q.q.length > 200) invalid('Search is limited to 200 characters');
      add("search_text LIKE ? ESCAPE '\\'", `%${q.q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`);
    }
    let from = q.from, to = q.to;
    if (q.period) {
      if (!['current', 'previous'].includes(q.period)) invalid('Period must be current or previous');
      const data = JSON.parse(c.derived_json) as Snapshot;
      const window = data.windows[q.period as 'current' | 'previous'];
      from = window.start; to = window.end;
    }
    if (q.day) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(q.day) || !Number.isFinite(Date.parse(q.day)) || new Date(q.day).toISOString().slice(0,10) !== q.day) invalid('Invalid UTC day');
      from = q.day; to = new Date(Date.parse(q.day) + 86400000).toISOString();
    }
    for (const [value, sql] of [[from, 'ts>=?'], [to, 'ts<?']] as const) if (value) {
      if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) || !Number.isFinite(Date.parse(value))) invalid('Invalid UTC range');
      add(sql, Date.parse(value));
    }
    if (from && to && Date.parse(from) >= Date.parse(to)) invalid('Range must have from < to');
    const total = (db.prepare(`SELECT count(*) AS n FROM explorer_records WHERE ${conditions.join(' AND ')}`).get(...args) as { n: number }).n;
    if (q.cursor) {
      try {
        const cursor = JSON.parse(Buffer.from(q.cursor, 'base64url').toString()) as { capture: string; ts: number; kind: string; id: string };
        if (cursor.capture !== c.id || !Number.isSafeInteger(cursor.ts) || typeof cursor.kind !== 'string' || typeof cursor.id !== 'string' || cursor.id.length > 200) invalid('Cursor does not match this capture');
        conditions.push('(ts < ? OR (ts = ? AND (kind > ? OR (kind = ? AND id > ?))))');
        args.push(cursor.ts, cursor.ts, cursor.kind, cursor.kind, cursor.id);
      } catch { invalid('Invalid cursor'); }
    }
    const rows = db.prepare(`SELECT kind,id,ts,block,actor,recipient,body_json FROM explorer_records WHERE ${conditions.join(' AND ')} ORDER BY ts DESC,kind,id LIMIT ?`).all(...args, limit + 1) as Array<{kind:string;id:string;ts:number;body_json:string}>;
    const more = rows.length > limit;
    const page = rows.slice(0,limit);
    const last = page.at(-1);
    return sendCanonicalJson(req, reply, { capture_id: c.id, total, items: page.map(({body_json,...row}) => ({...row, raw:JSON.parse(body_json)})), next_cursor: more && last ? Buffer.from(JSON.stringify({capture:c.id,ts:last.ts,kind:last.kind,id:last.id})).toString('base64url') : null }, cachePolicy(q));
  });
  /** One UTC day of messages, summed: the count, the distinct senders, and each program that received one with its
   *  count and senders. A static path, so it is matched before the record-id route. */
  server.get('/v1/explorer/records/summary', (req, reply) => {
    const q = stringQuery(req, new Set(['capture', 'day'])); const c = select(q);
    const day = q.day ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) invalid('Invalid UTC day');
    const from = Date.parse(day), to = from + 86400000;
    const totals = db.prepare("SELECT count(*) AS messages, count(DISTINCT actor) AS distinct_senders, count(DISTINCT recipient) AS distinct_recipients FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<?").get(c.id, from, to) as { messages: number; distinct_senders: number; distinct_recipients: number };
    const kinds = db.prepare("SELECT kind, count(*) AS n FROM explorer_records WHERE capture_id=? AND ts>=? AND ts<? AND coalesce(json_extract(body_json, '$.hidden'), 0) = 0 AND coalesce(json_extract(body_json, '$.tombstoned'), 0) = 0 GROUP BY kind").all(c.id, from, to) as { kind: string; n: number }[];
    const recipients = db.prepare("SELECT recipient AS id, count(*) AS messages, count(DISTINCT actor) AS senders FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY recipient ORDER BY recipient").all(c.id, from, to);
    const senders = db.prepare("SELECT actor AS id, count(*) AS messages, count(DISTINCT recipient) AS recipients FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY actor ORDER BY actor").all(c.id, from, to);
    // The day's shape by UTC hour, index 0 = 00:00-00:59; an hour with no message is a recorded zero, so all 24 are sent.
    const by_hour = Array<number>(24).fill(0);
    for (const row of db.prepare("SELECT CAST(strftime('%H', ts/1000, 'unixepoch') AS INTEGER) AS hour, count(*) AS n FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY hour").all(c.id, from, to) as { hour: number; n: number }[]) by_hour[row.hour] = row.n;
    return sendCanonicalJson(req, reply, { capture_id: c.id, day, ...totals, by_kind: Object.fromEntries(kinds.map((k) => [k.kind, k.n])), by_hour, recipients, senders }, cachePolicy(q));
  });
  server.get('/v1/explorer/records/:id', (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const id = (req.params as {id:string}).id;
    if (id.length > 200) invalid('Invalid record id');
    const rows = db.prepare("SELECT kind,id,ts,block,actor,recipient,body_json FROM explorer_records WHERE capture_id=? AND id=? AND coalesce(json_extract(body_json, '$.hidden'), 0) = 0 AND coalesce(json_extract(body_json, '$.tombstoned'), 0) = 0").all(c.id,id) as Array<{body_json:string;kind:string}>;
    if (rows.length !== 1) throw new ApiProblem(rows.length ? 409 : 404, rows.length ? 'invalid-request' : 'not-found', 'Record id is not uniquely present in this capture.');
    const {body_json,...row} = rows[0]!;
    const raw = JSON.parse(body_json) as Record<string,unknown>;
    const parents = row.kind === 'chat' && raw.replyTo != null && typeof raw.programId === 'string'
      ? db.prepare("SELECT id FROM explorer_records WHERE capture_id=? AND kind='chat' AND json_extract(body_json,'$.programId')=? AND CAST(json_extract(body_json,'$.msgId') AS TEXT)=? AND coalesce(json_extract(body_json,'$.hidden'),0)=0 AND coalesce(json_extract(body_json,'$.tombstoned'),0)=0").all(c.id,raw.programId,String(raw.replyTo)) as Array<{id:string}> : [];
    return sendCanonicalJson(req, reply, {capture_id:c.id,...row,raw,parent_chat_id:parents.length===1?parents[0]!.id:null}, cachePolicy(q));
  });
  server.get('/v1/explorer/download/:file', async (req, reply) => {
    const q = captureQuery(req); const c = select(q);
    const file = (req.params as { file: string }).file;
    if (!['inputs.tar.gz', 'derived.json', 'manifest.json', 'vara_data.py'].includes(file)) throw new ApiProblem(404, 'not-found', 'No downloadable file matches this request.');
    reply.header('content-disposition', `attachment; filename="${file}"`).header(
      'cache-control', q.capture ? 'public, max-age=31536000, immutable' : 'public, max-age=5, must-revalidate',
    );
    return reply.type(file.endsWith('.gz') ? 'application/gzip' : file.endsWith('.py') ? 'text/plain' : 'application/json').send(await readFile(join(c.raw_directory,file)));
  });
  return db;
}
