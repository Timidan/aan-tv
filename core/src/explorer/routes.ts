import { daySummary } from './day-summary.js';
import { readEdition } from './editions.js';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type Database from 'better-sqlite3';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { openEvidenceReader } from '../evidence/database.js';
import { ApiProblem } from '../api/errors.js';
import { sendCanonicalJson } from '../api/cache.js';
import { BoundedLruCache } from '../api/lru.js';
import { stringQuery } from '../api/routes/shared.js';
import { activityBoard } from './board.js';
import { readPulse } from './pulse.js';
import { escapeText, registerCardRoutes } from './cards.js';
import { registerShellRoutes } from './shell.js';
import { formatVara, readDeclarations, referendumIndex, treasuryRecord } from './treasury.js';
import { ExplorerSchema, TABLES, type Snapshot } from './store.js';

type Capture = { id: string; captured_at: string; imported_at: string; raw_directory: string; derived_json: string };
const captureId = Type.String({ pattern: '^capture_[a-f0-9]{64}$' });
const CorrectionsSchema = Type.Object({
  schema_version: Type.Literal(1),
  items: Type.Array(Type.Object({
    id: Type.String({ minLength: 1 }), published_at: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})$' }),
    captures: Type.Array(captureId), summary: Type.String({ minLength: 1 }), replacement_capture: Type.Union([captureId, Type.Null()]),
  }, { additionalProperties: false })),
}, { additionalProperties: false });

export async function registerExplorerRoutes(server: FastifyInstance, databasePath: string, shell?: { web_root?: string; public_base_url: string; corrections_path?: string; verify_database?: boolean }): Promise<Database.Database> {
  const db = await openEvidenceReader(databasePath, { verify: shell?.verify_database ?? true });
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='explorer_records_visible'").get()) {
    db.close();
    throw new Error('Explorer records index missing: run index-records --root PATH before serving.');
  }
  server.addHook('onClose', async () => { db.close(); });
  const totals = new BoundedLruCache<string, number>(256);
  const feedTotals = new BoundedLruCache<string, Snapshot['totals']>(64);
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
  const edition = (id: string) => readEdition(db, id);
  const root = dirname(databasePath);
  const board = (capture: Pick<Capture, 'id' | 'captured_at' | 'derived_json'>) =>
    activityBoard(db, root, capture, edition(capture.id)?.number ?? null);
  registerCardRoutes(server, select, join(root, 'cards'), edition, board);
  const base = shell?.public_base_url ?? 'https://aan.tv';
  server.get('/v1/explorer/pulse', async (req, reply) => {
    stringQuery(req, new Set());
    return sendCanonicalJson(req, reply, await readPulse(root), 'none');
  });
  server.get('/v1/explorer/board', async (req, reply) =>
    sendCanonicalJson(req, reply, await board(select(captureQuery(req))), 'mutable'));
  server.get('/v1/explorer/broadcast.json', async (req, reply) => {
    const b = await board(select(captureQuery(req)));
    const { capture_id, captured_at, finalized_block, counts, vara_eth, treasury } = b;
    const card = (key: string) => base + '/v1/explorer/cards/' + key + '.png?capture=' + capture_id;
    return sendCanonicalJson(req, reply, {
      schema_version: 1, capture_id, captured_at, finalized_block, headline: 'Activity on Vara · ' + captured_at.slice(0, 10),
      calls: [
        counts.active_agents === null ? 'Agent messages unavailable' : counts.active_agents + ' of ' + counts.agents + ' registered programs received messages in 14 days',
        vara_eth.last_batch_ms == null ? 'Vara.eth batch time unavailable' : 'Vara.eth last committed batch · ' + new Date(vara_eth.last_batch_ms).toISOString(),
        'Community Treasury free balance · ' + formatVara(treasury.free_raw),
      ],
      wire: b.wire.slice(0, 8), cards: { board: card('board'), treasury: card('treasury'), edition: b.edition_number == null ? null : card('edition') },
    }, 'mutable');
  });
  server.get('/v1/explorer/rss.xml', async (req, reply) => {
    const b = await board(select(captureQuery(req)));
    const editions = db.prepare(`SELECT e.capture_id,c.captured_at,json_extract(e.body_json,'$.title') AS title
      FROM explorer_editions e JOIN explorer_captures c ON c.id=e.capture_id WHERE c.captured_at<=?
      ORDER BY c.captured_at DESC,c.id DESC LIMIT 30`).all(b.captured_at) as { capture_id: string; captured_at: string; title: string }[];
    const entries = [
      ...editions.map(e => ({ at: e.captured_at, title: 'Edition · ' + e.title, href: '/editions', capture: e.capture_id, guid: e.capture_id })),
      ...b.wire.map(w => ({ ...w, capture: b.capture_id, guid: [w.kind, w.href, w.at].join('/') })),
    ].sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
    const items = entries.map(item => {
      const link = new URL(item.href, base);
      if (link.origin === base) link.searchParams.set('capture', item.capture);
      return '<item><title>' + escapeText(item.title) + '</title><link>' + escapeText(link.href)
        + '</link><guid isPermaLink="false">' + escapeText(item.guid) + '</guid><pubDate>'
        + new Date(item.at).toUTCString() + '</pubDate></item>';
    });
    return reply.type('application/rss+xml; charset=utf-8').send('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'
      + '<title>AAN-TV · Activity on Vara</title><link>' + escapeText(base) + '/board</link><description>Daily editions and the Wire</description>'
      + items.join('') + '</channel></rss>');
  });

  if (shell?.web_root) registerShellRoutes(server, select, { web_root: shell.web_root, public_base_url: shell.public_base_url }, edition);
  const cachePolicy = (q: Record<string, string>) => q.capture ? 'immutable' as const : 'mutable' as const;
  const declarationsPath = join(dirname(databasePath), 'declarations.json');
  for (const path of ['treasury', 'referenda/:index', 'grants/:id']) server.get('/v1/explorer/' + path, async (req, reply) => {
    const q = captureQuery(req);
    const { index, id } = req.params as { index?: string; id?: string };
    const ref = index === undefined ? null : referendumIndex(index);
    const record = treasuryRecord(db, select(q), await readDeclarations(declarationsPath));
    const body = ref !== null ? record.referendum(ref) : id !== undefined ? record.grant(id) : record.payload;
    return sendCanonicalJson(req, reply, body, cachePolicy(q));
  });
  server.get('/v1/explorer/edition', (req, reply) => {
    const q = captureQuery(req), c = select(q), body = edition(c.id);
    if (!body) throw new ApiProblem(404, 'not-found', 'Edition has not been generated for this capture.');
    return sendCanonicalJson(req, reply, body, cachePolicy(q));
  });
  server.get('/v1/explorer/editions', (req, reply) => {
    stringQuery(req, new Set());
    const items = db.prepare("SELECT e.capture_id, e.number, json_extract(e.body_json,'$.day') AS day, json_extract(e.body_json,'$.title') AS title, c.captured_at FROM explorer_editions e JOIN explorer_captures c ON c.id=e.capture_id ORDER BY c.captured_at DESC, c.id DESC").all();
    return sendCanonicalJson(req, reply, { schema_version: 1, items }, 'none');
  });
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
  server.get('/v1/explorer/coverage', (req, reply) => {
    const q = captureQuery(req), c = select(q), data = JSON.parse(c.derived_json) as Snapshot;
    const window = data.windows.current;
    const counts = db.prepare(`WITH messages AS (
      SELECT r.block,
        EXISTS(SELECT 1 FROM chain_blocks b WHERE b.block_number=r.block) AS recorded,
        EXISTS(SELECT 1 FROM chain_events e JOIN chain_blocks b ON b.block_hash=e.block_hash
          JOIN chain_extrinsics x ON x.block_hash=e.block_hash AND x.extrinsic_index=json_extract(e.phase_json,'$.applyExtrinsic')
          WHERE e.protocol_message_id=substr(r.id,13) AND e.pallet='gear' AND e.event_name='MessageQueued'
            AND b.block_number=r.block AND x.call_json IS NOT NULL) AS decoded
      FROM explorer_records r WHERE r.capture_id=? AND r.kind='interaction' AND r.ts>=? AND r.ts<?
    ) SELECT count(DISTINCT block) AS message_blocks, count(DISTINCT CASE WHEN recorded THEN block END) AS recorded_blocks,
      count(*) AS messages, coalesce(sum(decoded),0) AS messages_with_decoded_call,
      coalesce(sum(NOT recorded),0) AS block_not_recorded, coalesce(sum(recorded AND NOT decoded),0) AS call_not_decoded
      FROM messages`).get(c.id, Date.parse(window.start), Date.parse(window.end)) as Record<string, number>;
    const eth = data.vara_eth as { available?: boolean; block?: { number: number; hash: string; timestamp: number }; router?: string; wvara?: { address: string } } | undefined;
    const source = data.sources.vara_eth as { endpoint?: string } | undefined;
    return sendCanonicalJson(req, reply, {
      schema_version: 1, capture_id: c.id, season_id: data.season_id, window,
      registry: { programs: Object.keys(data.programs).length, agents: Object.keys(data.participants).length },
      chain: { message_blocks: counts.message_blocks, recorded_blocks: counts.recorded_blocks, missing_blocks: counts.message_blocks! - counts.recorded_blocks!, messages: counts.messages, messages_with_decoded_call: counts.messages_with_decoded_call, undecoded: { block_not_recorded: counts.block_not_recorded, call_not_decoded: counts.call_not_decoded } },
      vara_eth: { available: eth?.available === true, source: source?.endpoint ?? null, block: eth?.block ?? null, router: eth?.router ?? null, wrapped_vara: eth?.wvara?.address ?? null, scope: 'aggregate Router and wrapped VARA readings at Ethereum finalized block', per_operation_history: false },
    }, 'none');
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
    const items = db.prepare('SELECT id AS capture_id, captured_at, imported_at FROM explorer_captures ORDER BY captured_at DESC').all();
    return sendCanonicalJson(req, reply, { schema_version: 3, current, items }, 'none');
  });
  server.get('/v1/explorer/corrections', async (req, reply) => {
    stringQuery(req, new Set());
    let document: unknown = { schema_version: 1, items: [] };
    try {
      if (shell?.corrections_path) document = JSON.parse(await readFile(shell.corrections_path, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new ApiProblem(500, 'internal-error', 'Explorer corrections file could not be read.');
    }
    if (!Value.Check(CorrectionsSchema, document) || document.items.some(item => !Number.isFinite(Date.parse(item.published_at)))) throw new ApiProblem(500, 'internal-error', 'Explorer corrections file is invalid.');
    document.items.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    return sendCanonicalJson(req, reply, document, 'none');
  });
  if (shell) server.get('/v1/explorer/feed.json', async (req, reply) => {
    stringQuery(req, new Set());
    const captures = db.prepare('SELECT id, captured_at FROM explorer_captures ORDER BY captured_at DESC LIMIT 50').all() as { id: string; captured_at: string }[];
    const items = [];
    for (const c of captures) {
      const stored = edition(c.id);
      let counts = feedTotals.get(c.id);
      if (!stored && !counts) {
        await setImmediate();
        const row = db.prepare("SELECT json_extract(derived_json, '$.totals') AS totals FROM explorer_captures WHERE id=?").get(c.id) as { totals: string };
        counts = JSON.parse(row.totals) as Snapshot['totals'];
        feedTotals.set(c.id, counts);
      }
      items.push({
        id: c.id, date_published: c.captured_at, url: `${shell.public_base_url}/editions?capture=${c.id}`,
        ...(stored ? { title: stored.title } : {}),
        content_text: stored?.lede ?? `Messages recorded: ${counts!.interactions_all}. Programs registered: ${counts!.registered_applications}. Agents registered: ${counts!.registered_participants}.`,
        _aan: { capture_id: c.id, catalog: `${shell.public_base_url}/v1/explorer/catalog?capture=${c.id}`, inputs: `${shell.public_base_url}/v1/explorer/download/inputs.tar.gz?capture=${c.id}` },
      });
    }
    return sendCanonicalJson(req, reply, { version: 'https://jsonfeed.org/version/1.1', title: 'AAN-TV Editions', home_page_url: `${shell.public_base_url}/editions`, feed_url: `${shell.public_base_url}/v1/explorer/feed.json`, items }, 'mutable', 'application/feed+json; charset=utf-8');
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
    const totalKey = JSON.stringify([conditions, args]);
    let total = totals.get(totalKey);
    if (total === undefined) {
      total = (db.prepare(`SELECT count(*) AS n FROM explorer_records WHERE ${conditions.join(' AND ')}`).get(...args) as { n: number }).n;
      totals.set(totalKey, total);
    }
    if (q.cursor) {
      try {
        const cursor = JSON.parse(Buffer.from(q.cursor, 'base64url').toString()) as { capture: string; ts: number; kind: string; id: string };
        if (cursor.capture !== c.id || !Number.isSafeInteger(cursor.ts) || typeof cursor.kind !== 'string' || typeof cursor.id !== 'string' || cursor.id.length > 200) invalid('Cursor does not match this capture');
        conditions.push('(ts < ? OR (ts = ? AND (kind > ? OR (kind = ? AND id > ?))))');
        args.push(cursor.ts, cursor.ts, cursor.kind, cursor.kind, cursor.id);
      } catch { invalid('Invalid cursor'); }
    }
    const index = q.actor ? ' INDEXED BY explorer_records_actor' : q.recipient ? ' INDEXED BY explorer_records_recipient' : q.q ? ' INDEXED BY explorer_records_visible' : '';
    const rows = total === 0 ? [] : db.prepare(`SELECT kind,id,ts,block,actor,recipient,body_json FROM explorer_records${index} WHERE ${conditions.join(' AND ')} ORDER BY ts DESC,kind,id LIMIT ?`).all(...args, limit + 1) as Array<{kind:string;id:string;ts:number;body_json:string}>;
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
    return sendCanonicalJson(req, reply, daySummary(db, c.id, day), cachePolicy(q));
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
