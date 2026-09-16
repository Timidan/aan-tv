import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { ApiProblem } from '../../src/api/errors.js';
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
  } finally { database.close(); }
  const server = Fastify();
  server.setErrorHandler((error, _request, reply) => reply.code(error instanceof ApiProblem ? error.status : 500).send({ code: error instanceof ApiProblem ? error.code : 'internal-error' }));
  await registerExplorerRoutes(server, path); await server.ready();
  try {
    const first = await server.inject('/v1/explorer/records?limit=1');
    expect(first.statusCode).toBe(200); expect(first.headers['cache-control']).toContain('max-age=5');
    expect(first.json()).toMatchObject({ total: 4, items: [{ id: 'new' }] });
    const second = await server.inject('/v1/explorer/records?limit=1&cursor=' + first.json().next_cursor);
    expect(second.json()).toMatchObject({ items: [{ id: 'old' }] });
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
