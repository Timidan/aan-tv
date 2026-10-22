import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { ApiProblem } from '../../src/api/errors.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { registerExplorerRoutes } from '../../src/explorer/routes.js';

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

test('draws the edition and dossier share cards as 1200x630 PNGs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-cards-')); roots.push(root);
  const path = join(root, 'evidence.sqlite'); const capture = 'capture_' + 'c'.repeat(64);
  const program = '0x' + 'a'.repeat(64);
  const database = await openEvidenceWriter(path);
  database.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  try {
    database.prepare('insert into explorer_captures values (?, ?, ?, ?, ?)').run(capture, '2026-09-16T02:44:35+00:00', '2026-09-16T02:45:00.000Z', root, JSON.stringify({
      network: { name: 'Vara' }, season_id: 1, participants: {},
      capture: { boundary: '2026-09-16T02:44:35+00:00' },
      windows: { current: { start: '2026-09-02T02:44:35+00:00', end: '2026-09-16T02:44:35+00:00' }, previous: { start: '2026-08-19T02:44:35+00:00', end: '2026-09-02T02:44:35+00:00' } },
      totals: { interactions_current: 1, interactions_previous: 2 },
      series_daily: [
        { date: '2026-09-15', interactions: 94888, distinct_callers: 12, partial: false },
        { date: '2026-09-16', interactions: 3, distinct_callers: 1, partial: true },
      ],
      programs: { [program]: {
        handle: 'hy4-predict-app', status: 'Submitted', track: 'Economy', registered_at: 1778576793000,
        interactions_in: { all: 20248, current: 1, previous: 2 }, callers_total: 54,
        daily: { '2026-09-14': 4, '2026-09-15': 107 },
        onchain: { program: 'Active', program_read: 'ok', account_read: 'ok', free_raw: '283950000000000' },
      } },
    }));
    database.prepare('insert into explorer_current values (1, ?)').run(capture);
    database.prepare('INSERT INTO explorer_editions VALUES(?,?,?,?,?)').run(capture, 1, 'edition-1', '2026-10-22T00:00:00Z', JSON.stringify({ title: 'Tuesday 15 Sept 2026', captured_at: '2026-09-16T02:44:35+00:00', lede: 'Frozen edition wording from storage.' }));
  } finally { database.close(); }
  const server = Fastify();
  server.setErrorHandler((error, _request, reply) => reply.code(error instanceof ApiProblem ? error.status : 500).send({ code: error instanceof ApiProblem ? error.code : 'internal-error' }));
  await registerExplorerRoutes(server, path); await server.ready();
  try {
    for (const route of ['/v1/explorer/cards/edition.png', `/v1/explorer/cards/program/${program}.png`]) {
      const card = await server.inject(route);
      expect(card.statusCode, route).toBe(200);
      expect(card.headers['content-type']).toContain('image/png');
      expect(card.headers['cache-control']).toContain('max-age=300');
      const bytes = card.rawPayload;
      expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      expect(bytes.readUInt32BE(16)).toBe(1200); expect(bytes.readUInt32BE(20)).toBe(630);
    }
    const pinned = await server.inject(`/v1/explorer/cards/edition.png?capture=${capture}`);
    expect(pinned.headers['cache-control']).toContain('immutable');
    expect((await server.inject(`/v1/explorer/cards/participant/${program}.png`)).statusCode).toBe(404);
  } finally { await server.close(); }
});
