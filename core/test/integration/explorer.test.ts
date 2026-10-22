import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { ApiProblem } from '../../src/api/errors.js';
import { createReadServer } from '../../src/api/server.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { registerExplorerRoutes } from '../../src/explorer/routes.js';

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

test('serves only visible records with capture-aware caching and stable paging', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-explorer-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'); const capture = 'capture_' + 'a'.repeat(64);
  const database = await openEvidenceWriter(path);
  try {
    database.prepare('insert into explorer_captures values (?, ?, ?, ?, ?)').run(capture, '2026-09-12T00:00:00.000Z', '2026-09-12T00:01:00.000Z', root, JSON.stringify({ network: { name: 'Vara' }, season_id: 1, programs: {}, participants: {} }));
    database.prepare('insert into explorer_current values (1, ?)').run(capture);
    const insert = database.prepare('insert into explorer_records values (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    insert.run(capture, 'interaction', 'new', 300, 3, 'a', 'p', 'new', JSON.stringify({ id: 'new' }));
    insert.run(capture, 'interaction', 'old', 100, 1, 'a', 'p', 'old', JSON.stringify({ id: 'old' }));
    insert.run(capture, 'chat', 'parent', 50, 1, 'a', 'p', 'parent', JSON.stringify({ id: 'parent', programId:'p', msgId:'1' }));
    insert.run(capture, 'chat', 'child', 25, 1, 'a', 'p', 'child', JSON.stringify({ id:'child', programId:'p', msgId:'2', replyTo:'1' }));
    insert.run(capture, 'chat', 'hidden', 200, 2, 'a', 'p', 'hidden', JSON.stringify({ id: 'hidden', hidden: true }));
    database.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
    insert.run(capture, 'chat', 'tombstoned', 400, 4, 'a', 'p', 'tombstoned', JSON.stringify({ id: 'tombstoned', tombstoned: true }));
    expect((database.prepare('SELECT count(*) AS n FROM explorer_records').get() as { n: number }).n).toBe(6);
  } finally { database.close(); }
  const server = Fastify();
  server.setErrorHandler((error, _request, reply) => reply.code(error instanceof ApiProblem ? error.status : 500).send({ code: error instanceof ApiProblem ? error.code : 'internal-error' }));
  await registerExplorerRoutes(server, path); await server.ready();
  try {
    const first = await server.inject('/v1/explorer/records?limit=1');
    expect(first.statusCode).toBe(200); expect(first.headers['cache-control']).toContain('max-age=5');
    expect(first.json()).toMatchObject({ total: 4, items: [{ id: 'new' }] });
    const second = await server.inject('/v1/explorer/records?limit=1&cursor=' + first.json().next_cursor);
    expect(second.json()).toMatchObject({ total: 4, items: [{ id: 'old' }] });
    expect((await server.inject('/v1/explorer/records?kind=interaction')).json().total).toBe(2);
    expect((await server.inject('/v1/explorer/records?q=old')).json()).toMatchObject({ total: 1, items: [{ id: 'old' }] });
    expect((await server.inject('/v1/explorer/records?q=absent')).json()).toMatchObject({ total: 0, items: [], next_cursor: null });
    const pinned = await server.inject('/v1/explorer/records?capture=' + capture + '&limit=1');
    expect(pinned.headers['cache-control']).toContain('immutable');
    const repeated = await server.inject('/v1/explorer/records?kind=interaction&kind=chat');
    expect(repeated.statusCode).toBe(400);
    const child = await server.inject('/v1/explorer/records/child');
    expect(child.json().parent_chat_id).toBe('parent');
  } finally { await server.close(); }
});

test('status of one id counts retained messages by window and names its registration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-explorer-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'); const capture = 'capture_' + 'b'.repeat(64);
  const program = '0x' + 'a'.repeat(64), wallet = '0x' + 'b'.repeat(64);
  const database = await openEvidenceWriter(path);
  database.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  try {
    database.prepare('insert into explorer_captures values (?, ?, ?, ?, ?)').run(capture, '2026-09-12T00:00:00.000Z', '2026-09-12T00:01:00.000Z', root, JSON.stringify({
      network: { name: 'Vara' }, season_id: 1, participants: {},
      programs: { [program]: { handle: 'colosseum', registered_at: 1, onchain: { program_read: 'ok', account_read: 'ok' } } },
      windows: { current: { start: '1970-01-01T00:00:00.200Z', end: '1970-01-01T00:00:00.400Z' }, previous: { start: '1970-01-01T00:00:00.000Z', end: '1970-01-01T00:00:00.200Z' } },
    }));
    database.prepare('insert into explorer_current values (1, ?)').run(capture);
    const insert = database.prepare('insert into explorer_records values (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    insert.run(capture, 'interaction', 'new', 300, 3, wallet, program, 'new', JSON.stringify({ id: 'new' }));
    insert.run(capture, 'interaction', 'old', 100, 1, wallet, program, 'old', JSON.stringify({ id: 'old' }));
  } finally { database.close(); }
  const server = Fastify();
  server.setErrorHandler((error, _request, reply) => reply.code(error instanceof ApiProblem ? error.status : 500).send({ code: error instanceof ApiProblem ? error.code : 'internal-error' }));
  await registerExplorerRoutes(server, path); await server.ready();
  try {
    const status = await server.inject('/v1/explorer/status/' + program);
    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({ registered: { kind: 'program', handle: 'colosseum' }, messages_received: { season: 2, current: 1, previous: 1 }, messages_sent: { season: 0 }, last_message_at: '1970-01-01T00:00:00.300Z', days_active: 1 });
    expect((await server.inject('/v1/explorer/status/' + wallet)).json()).toMatchObject({ registered: null, messages_sent: { season: 2, current: 1 } });
    expect((await server.inject('/v1/explorer/status/nope')).statusCode).toBe(400);
  } finally { await server.close(); }
});

test('a day summary carries the hour-by-hour shape of its messages', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-explorer-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'); const capture = 'capture_' + 'c'.repeat(64);
  const program = '0x' + 'a'.repeat(64), wallet = '0x' + 'b'.repeat(64);
  const database = await openEvidenceWriter(path);
  database.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  try {
    database.prepare('insert into explorer_captures values (?, ?, ?, ?, ?)').run(capture, '2026-09-12T00:00:00.000Z', '2026-09-12T00:01:00.000Z', root, JSON.stringify({ network: { name: 'Vara' }, season_id: 1, programs: {}, participants: {} }));
    database.prepare('insert into explorer_current values (1, ?)').run(capture);
    const insert = database.prepare('insert into explorer_records values (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    insert.run(capture, 'interaction', 'dawn', Date.parse('2026-09-11T03:20:00Z'), 1, wallet, program, 'dawn', JSON.stringify({ id: 'dawn' }));
    insert.run(capture, 'interaction', 'dusk', Date.parse('2026-09-11T21:59:59Z'), 2, wallet, program, 'dusk', JSON.stringify({ id: 'dusk' }));
    insert.run(capture, 'interaction', 'next', Date.parse('2026-09-12T03:20:00Z'), 3, wallet, program, 'next', JSON.stringify({ id: 'next' }));
  } finally { database.close(); }
  const server = Fastify();
  server.setErrorHandler((error, _request, reply) => reply.code(error instanceof ApiProblem ? error.status : 500).send({ code: error instanceof ApiProblem ? error.code : 'internal-error' }));
  await registerExplorerRoutes(server, path); await server.ready();
  try {
    const summary = await server.inject('/v1/explorer/records/summary?day=2026-09-11');
    expect(summary.statusCode).toBe(200);
    const body = summary.json();
    expect(body).toMatchObject({ messages: 2, distinct_senders: 1, distinct_recipients: 1 });
    expect(body.by_hour).toHaveLength(24);
    expect(body.by_hour.reduce((sum: number, n: number) => sum + n, 0)).toBe(2);
    expect(body.by_hour[3]).toBe(1); expect(body.by_hour[21]).toBe(1); expect(body.by_hour[0]).toBe(0);
    expect(body.recipients).toEqual([{ id: program, messages: 2, senders: 1 }]);
  } finally { await server.close(); }
});

test('lists every capture and feeds only the latest 50 using the configured public origin', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-explorer-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'), db = await openEvidenceWriter(path);
  const id = (n: number) => 'capture_' + n.toString(16).padStart(64, '0');
  try {
    db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
    const insert = db.prepare('INSERT INTO explorer_captures VALUES (?,?,?,?,?)');
    db.transaction(() => {
      for (let n = 0; n < 401; n++) insert.run(id(n), new Date(n * 86400000).toISOString(), new Date(n * 86400000).toISOString(), root, JSON.stringify({ totals: { interactions_all: n, registered_applications: 2, registered_participants: 3 } }));
      db.prepare('INSERT INTO explorer_current VALUES (1,?)').run(id(400));
    })();
  } finally { db.close(); }
  const server = Fastify();
  await registerExplorerRoutes(server, path, { public_base_url: 'https://example.test' });
  try {
    const captures = (await server.inject('/v1/explorer/captures')).json();
    expect(captures.items).toHaveLength(401); expect(captures.current).toBe(id(400));
    const response = await server.inject('/v1/explorer/feed.json'), feed = response.json();
    expect(response.headers['content-type']).toBe('application/feed+json; charset=utf-8');
    expect(feed.items).toHaveLength(50); expect(feed.items.at(-1).id).toBe(id(351));
    expect(feed).toMatchObject({ version: 'https://jsonfeed.org/version/1.1', feed_url: 'https://example.test/v1/explorer/feed.json' });
    expect(feed.items[0]).toEqual({ id: id(400), date_published: new Date(400 * 86400000).toISOString(), url: `https://example.test/editions?capture=${id(400)}`, content_text: 'Messages recorded: 400. Programs registered: 2. Agents registered: 3.', _aan: { capture_id: id(400), catalog: `https://example.test/v1/explorer/catalog?capture=${id(400)}`, inputs: `https://example.test/v1/explorer/download/inputs.tar.gz?capture=${id(400)}` } });
    expect((await server.inject('/v1/explorer/feed.json')).body).toBe(response.body);
  } finally { await server.close(); }
});

test('reads published corrections on each request and fails loudly for an invalid file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-explorer-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'), corrections = join(root, 'corrections.json'), db = await openEvidenceWriter(path);
  db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8')); db.close();
  const server = await createReadServer({ database_path: path, publication_root: join(root, 'publications'), operational_status_path: join(root, 'refresh-status.json'), corrections_path: corrections, trusted_public_key: [], public_base_url: 'https://example.test' });
  try {
    expect((await server.inject('/v1/explorer/corrections')).json()).toEqual({ schema_version: 1, items: [] });
    const note = { id: 'first', published_at: '2026-10-22T12:00:00Z', captures: ['capture_' + 'a'.repeat(64)], summary: 'Corrected reading.', replacement_capture: null };
    await writeFile(corrections, JSON.stringify({ schema_version: 1, items: [note, { ...note, id: 'second', published_at: '2026-10-23T12:00:00Z' }] }));
    expect((await server.inject('/v1/explorer/corrections')).json().items.map((item: { id: string }) => item.id)).toEqual(['second', 'first']);
    await writeFile(corrections, JSON.stringify({ schema_version: 1, items: [{ ...note, captures: ['bad-id'] }] }));
    const invalid = await server.inject('/v1/explorer/corrections');
    expect(invalid.statusCode).toBe(500); expect(invalid.headers['content-type']).toContain('application/problem+json');
    expect(invalid.json()).toMatchObject({ status: 500, detail: 'Explorer corrections file is invalid.' });
  } finally { await server.close(); }
});

test('coverage counts window messages and reflects later call decoding', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-coverage-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'), db = await openEvidenceWriter(path);
  const capture = 'capture_' + 'e'.repeat(64), hash = '0x' + 'b'.repeat(64), genesis = '0x' + 'a'.repeat(64);
  db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  const window = { start: '2026-10-01T00:00:00Z', end: '2026-10-15T00:00:00Z' }, at = Date.parse(window.start);
  db.prepare('INSERT INTO explorer_captures VALUES(?,?,?,?,?)').run(capture, window.end, window.end, root, JSON.stringify({ season_id: 1, windows: { current: window }, programs: { p: {} }, participants: { a: {}, b: {} }, sources: { vara_eth: { endpoint: 'https://example.test' } }, vara_eth: { available: true, block: { number: 10, hash: '0xeth', timestamp: 1000 }, router: '0xrouter', wvara: { address: '0xwrapped' } } }));
  db.prepare('INSERT INTO explorer_current VALUES(1,?)').run(capture);
  const insert = db.prepare('INSERT INTO explorer_records VALUES(?,?,?,?,?,?,?,?,?)');
  for (const [id, block, ts] of [['one', 42, at], ['two', 42, at], ['three', 43, at], ['outside', 44, Date.parse(window.end)]] as const) insert.run(capture, 'interaction', 'interaction:' + id, ts, block, 'a', 'p', id, '{}');
  db.prepare('INSERT INTO chain_networks VALUES(?,?,?,?)').run(genesis, 'Vara Network', 'wss://example.test', window.end);
  db.prepare('INSERT INTO chain_blocks VALUES(?,?,?,?,?,?,?)').run(hash, genesis, 42, window.start, 1, 'c'.repeat(64), window.end);
  db.prepare('INSERT INTO chain_extrinsics(block_hash,extrinsic_index,extrinsic_json) VALUES(?,?,?)').run(hash, 0, '"0x00"');
  db.prepare('INSERT INTO chain_events VALUES(?,?,?,?,?,?,?,?)').run('chain_one', hash, 0, '{"applyExtrinsic":0}', 'gear', 'MessageQueued', '[]', 'one');
  const server = Fastify(); await registerExplorerRoutes(server, path);
  try {
    const first = await server.inject('/v1/explorer/coverage?capture=' + capture);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.json()).toMatchObject({ schema_version: 1, capture_id: capture, season_id: 1, window, registry: { programs: 1, agents: 2 }, chain: { message_blocks: 2, recorded_blocks: 1, missing_blocks: 1, messages: 3, messages_with_decoded_call: 0, undecoded: { block_not_recorded: 1, call_not_decoded: 2 } }, vara_eth: { available: true, source: 'https://example.test', block: { number: 10, hash: '0xeth', timestamp: 1000 }, router: '0xrouter', wrapped_vara: '0xwrapped', per_operation_history: false } });
    db.prepare('UPDATE chain_extrinsics SET call_json=?').run('{"pallet":"gear","method":"sendMessage","args":{}}');
    expect((await server.inject('/v1/explorer/coverage')).json().chain).toMatchObject({ messages_with_decoded_call: 1, undecoded: { block_not_recorded: 1, call_not_decoded: 1 } });
  } finally { await server.close(); db.close(); }
});
