import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createReadServer } from '../../src/api/server.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { backfillEditions, readEdition, storeEdition } from '../../src/explorer/editions.js';
import { importExplorer, TABLES } from '../../src/explorer/store.js';
import { sha256Bytes } from '../../src/capture/files.js';

const id = (n: number) => 'capture_' + String(n).padStart(64, '0');
const program = '0x' + 'a'.repeat(64), joined = '0x' + 'b'.repeat(64);
const boundary = (n: number) => new Date(Date.UTC(2026, 9, 19 + n, 6)).toISOString();
function snapshot(n: number) {
  const day = boundary(n - 1).slice(0, 10), at = Date.parse(day) + 3600000;
  const account = { account_read: 'ok', program_read: 'ok', program: 'Active', free_raw: String(BigInt(n) * 12000000000000n), reserved_raw: '0', frozen_raw: '0', nonce: n * 3 };
  return {
    schema_version: 3, season_id: 1, network: { name: 'Vara' }, computed_at: boundary(n), capture: { boundary: boundary(n) },
    coverage: { start: '2026-10-01', end: boundary(n) }, windows: { current: { start: boundary(n - 14), end: boundary(n) }, previous: { start: boundary(n - 28), end: boundary(n - 14) } },
    totals: { registered_applications: 1, registered_participants: n === 3 ? 1 : 0, interactions_all: n === 3 ? 1 : 0, chat_messages_all: 0, announcements_all: 0, review_decisions: 0 },
    window_totals: { current: { interactions: n === 3 ? 1 : 0 }, previous: { interactions: 1000 } },
    sources: { chain: { finalized_block: 1000 } }, rules: {},
    programs: { [program]: { handle: 'agent-x', owner: program, registered_at: 0, onchain: account } },
    participants: n === 3 ? { [joined]: { handle: 'wallet-y', joined_at: at, onchain: account } } : {},
    series_daily: [{ date: day, partial: false, interactions: n === 3 ? 1 : 0, distinct_callers: 1, chat_messages: 0, announcements: 0, review_decisions: 0 }],
    recent_announcements: n === 3 ? [{ ts: at, title: 'Ready', handle: null, kind: 'StatusUpdate' }] : [],
    review_decisions: n === 3 ? [{ at, program, handle: null, verdict: 'ApprovedForListing', old: 'Pending', new: 'Approved' }] : [],
    cross_checks: { app_integrations_in: { mismatches: [] } },
  };
}

test('freezes wording once, backfills in capture order and serves stored editions and feed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-editions-')), path = join(root, 'evidence.sqlite');
  const db = await openEvidenceWriter(path);
  db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  const api = await createReadServer({ database_path: path, publication_root: join(root, 'publications'), operational_status_path: join(root, 'refresh-status.json'), trusted_public_key: [], public_base_url: 'https://example.test' });
  try {
    for (const n of [3, 1, 2]) db.prepare('INSERT INTO explorer_captures VALUES(?,?,?,?,?)').run(id(n), boundary(n), boundary(n), root, JSON.stringify(snapshot(n)));
    db.prepare('INSERT INTO explorer_current VALUES(1,?)').run(id(3));
    db.prepare('INSERT INTO explorer_records VALUES(?,?,?,?,?,?,?,?,?)').run(id(3), 'interaction', 'interaction:one', Date.parse('2026-10-21T10:00:00Z'), 1, joined, program, '', '{}');
    const missing = await api.inject('/v1/explorer/edition');
    expect(missing.statusCode).toBe(404); expect(missing.headers['content-type']).toContain('application/problem+json');
    expect(backfillEditions(db)).toBe(3);
    expect(db.prepare('SELECT capture_id,number FROM explorer_editions ORDER BY rowid').all()).toEqual([1, 2, 3].map(n => ({ capture_id: id(n), number: n })));
    const body = readEdition(db, id(3))!;
    expect(body.lede).toContain('1 message against 1\u00a0000');
    expect(body.on_day.reviews).toEqual([{ title: 'Approved for listing', detail: 'agent-x · Pending → Approved', href: '/programs/' + program }]);
    expect(body.on_day.announcements).toEqual([{ title: 'Ready', detail: 'unnamed · status update' }]);
    expect(body.since?.accounts[0]?.detail).toBe('free +12.00 VARA · nonce +3');
    expect(body.hours).toHaveLength(24); expect(body.hours?.[10]).toBe(1);
    expect(body.predecessor).toEqual({ capture_id: id(2), captured_at: boundary(2) });
    expect(readEdition(db, id(1))?.since).toBeNull();
    const before = db.prepare('SELECT * FROM explorer_editions ORDER BY rowid').all();
    expect(backfillEditions(db)).toBe(0);
    db.prepare('INSERT INTO explorer_captures VALUES(?,?,?,?,?)').run(id(0), boundary(0), boundary(0), root, JSON.stringify(snapshot(0)));
    expect(storeEdition(db, id(3))).toBe(false);
    expect(db.prepare('SELECT * FROM explorer_editions ORDER BY rowid').all()).toEqual(before);
    expect((await api.inject('/v1/explorer/edition')).json()).toEqual(body);
    expect((await api.inject('/v1/explorer/edition?capture=' + id(1))).headers['cache-control']).toContain('immutable');
    expect((await api.inject('/v1/explorer/editions')).json()).toEqual({ schema_version: 1, items: [3, 2, 1].map(n => { const b = readEdition(db, id(n))!; return { capture_id: b.capture_id, number: n, day: b.day, title: b.title, captured_at: b.captured_at }; }) });
    expect((await api.inject('/v1/explorer/feed.json')).json().items[0]).toMatchObject({ title: body.title, content_text: body.lede });
  } finally { await api.close(); db.close(); await rm(root, { recursive: true, force: true }); }
});

test('import accepts the capture and its frozen edition together', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-edition-import-')), path = join(root, 'evidence.sqlite');
  try {
    const script = "import shutil,sys\nfrom pathlib import Path\nshutil.copyfile(Path(__file__).with_name('fixture.json'), sys.argv[sys.argv.index('--out')+1])\n";
    await writeFile(join(root, 'vara_data.py'), script);
    const inputs = [];
    for (const name of Object.values(TABLES)) {
      const bytes = JSON.stringify({ endpoint: 'fixture', request_started_at: boundary(4), request_finished_at: boundary(4), rows: [], total_count: 0, source_watermark: { block: 1 } });
      await writeFile(join(root, name + '.json'), bytes); inputs.push({ name, sha256: sha256Bytes(Buffer.from(bytes)) });
    }
    const bytes = JSON.stringify({ ...snapshot(4), provenance: { derivation_sha256: sha256Bytes(Buffer.from(script)), inputs } });
    await writeFile(join(root, 'fixture.json'), bytes); await writeFile(join(root, 'manifest.json'), '{}');
    const capture = await importExplorer(path, join(root, 'fixture.json'), root);
    const db = await openEvidenceWriter(path);
    try { expect(readEdition(db, capture)).toMatchObject({ capture_id: capture, number: 1, method: 'edition-1', predecessor: null }); } finally { db.close(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});
