import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { openEvidenceWriter } from '../../src/evidence/database.js';
import { registerExplorerRoutes } from '../../src/explorer/routes.js';

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

const INDEX = `<!doctype html>
<html lang="en"><head>
<meta name="description" content="An independent public record." />
<meta property="og:title" content="AAN-TV" />
<meta property="og:description" content="An independent public record." />
<meta property="og:image" content="https://aan.tv/brand/share.png" />
<meta property="og:image:alt" content="AAN-TV" />
<meta name="twitter:card" content="summary_large_image" />
<title>AAN-TV</title>
</head><body><div id="root"></div></body></html>`;

const capture = 'capture_' + 'd'.repeat(64);
const program = '0x' + 'b'.repeat(64);

async function evidence(root: string): Promise<string> {
  const path = join(root, 'evidence.sqlite');
  const database = await openEvidenceWriter(path);
  database.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  try {
    database.prepare('insert into explorer_captures values (?, ?, ?, ?, ?)').run(capture, '2026-09-16T02:44:35+00:00', '2026-09-16T02:45:00.000Z', root, JSON.stringify({
      capture: { boundary: '2026-09-16T02:44:35+00:00' }, participants: {},
      series_daily: [{ date: '2026-09-15', interactions: 34, chat_messages: 2, announcements: 0, review_decisions: 1, partial: false }, { date: '2026-09-16', interactions: 3, partial: true }],
      programs: { [program]: { handle: 'HY4 Predict App', registered_at: 1779580800000, interactions_in: { all: 34, current: 0 }, callers_total: 3 } },
    }));
    database.prepare('insert into explorer_current values (1, ?)').run(capture);
    database.prepare('INSERT INTO explorer_editions VALUES(?,?,?,?,?)').run(capture, 1, 'edition-1', '2026-10-22T00:00:00Z', JSON.stringify({ title: 'Tuesday 15 Sept 2026', captured_at: '2026-09-16T02:44:35+00:00', lede: 'Frozen edition wording from storage.' }));
  } finally { database.close(); }
  return path;
}

test('serves the app shell with the page link-preview tags, and only when a web root is given', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-shell-')); roots.push(root);
  const path = await evidence(root);
  await writeFile(join(root, 'index.html'), INDEX);

  const server = Fastify();
  await registerExplorerRoutes(server, path, { web_root: root, public_base_url: 'https://aan.tv' });
  await server.ready();
  try {
    const page = await server.inject('/programs/hy4-predict-app');
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(page.headers['cache-control']).toBe('public, max-age=300');
    expect(page.body).toContain('<title>HY4 Predict App · Program · AAN-TV</title>');
    expect(page.body).toContain(`<meta property="og:image" content="https://aan.tv/v1/explorer/cards/program/${program}.png?capture=${capture}" />`);
    expect(page.body).toContain(`<meta name="twitter:image" content="https://aan.tv/v1/explorer/cards/program/${program}.png?capture=${capture}" />`);
    expect(page.body).toContain('content="34 messages received this season, 0 in the last 14 days, 3 distinct senders. Registered 24 May 2026."');

    const edition = await server.inject('/editions');
    expect(edition.body).toContain(`<meta property="og:image" content="https://aan.tv/v1/explorer/cards/edition.png?capture=${capture}" />`);
    expect(edition.body).toContain('<title>Edition · Tuesday 15 Sept 2026 · AAN-TV</title>');
    expect(edition.body).toContain('content="Frozen edition wording from storage."');

    // An unknown key is the app's own not-found page, served with the default tags.
    const unknown = await server.inject('/agents/nobody');
    expect(unknown.statusCode).toBe(200);
    expect(unknown.body).toContain('<title>AAN-TV</title>');
    expect(unknown.body).toContain('content="https://aan.tv/brand/share.png"');
  } finally { await server.close(); }

  const bare = Fastify();
  await registerExplorerRoutes(bare, path, { public_base_url: 'https://aan.tv' });
  await bare.ready();
  try { expect((await bare.inject('/editions')).statusCode).toBe(404); } finally { await bare.close(); }
});
