import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { createReadServer } from '../../src/api/server.js';
import { createIntakeServer } from '../../src/disputes/server.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { Keyring } from '@polkadot/api';
import { cryptoWaitReady } from '@polkadot/util-crypto';
import { readWatchlist } from '../../src/explorer/listings.js';
import { listingSignMessage } from '../../src/explorer/signatures.js';

const toHex = (bytes: Uint8Array) => '0x' + Buffer.from(bytes).toString('hex');

const program = '0x' + 'a'.repeat(64), app = '0x' + 'b'.repeat(64);
const now = '2026-11-28T06:00:00Z', then = '2026-11-27T06:00:00Z';
const current = 'capture_' + '1'.repeat(64), prior = 'capture_' + '0'.repeat(64);
const entry = { id: app, name: 'Vara & Co', category: 'game', added_at: then };
const base = '/v1/explorer/';

test('the mainnet seed passes the board watchlist validator', async () => {
  const path = fileURLToPath(new URL('../../../ops/watchlist.mainnet.json', import.meta.url));
  expect((await readWatchlist(path)).length).toBeGreaterThan(0);
});

test('board, Wire, pulse and syndication share evidence without changing the edition', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-board-')), path = join(root, 'evidence.sqlite');
  const db = await openEvidenceWriter(path);
  db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  const insert = db.prepare('INSERT INTO explorer_captures VALUES(?,?,?,?,?)');
  insert.run(prior, then, then, root, JSON.stringify({
    programs: {}, chain: { head: { block: 100 }, runtime: { spec_version: 1 },
      governance: { referendum_count: 2, referenda: [{ index: 1, state: 'ongoing' }] } },
    vara_eth: { available: true, programs: 2, last_batch_ms: 10 },
  }));
  insert.run(current, now, now, root, JSON.stringify({
    programs: { [program]: { handle: 'A<&', registered_at: Date.parse(then) - 10 * 86400000,
      daily: { '2026-11-27': 1 }, interactions_in: { current: 2, previous: 0 }, unique_callers_current: 1 } },
    chain: { head: { block: 120 }, runtime: { spec_version: 2 }, bridge: { message_nonce: '123', queue_length: 3 },
      governance: { referendum_count: 3, referenda: [{ index: 2, state: 'ongoing' }, { index: 1, state: 'approved', decided_block: 102 }] },
      treasury: { account_read: 'failed', spends: [{ index: 7, referendum_index: 1, payout_block: 104 }] } },
    vara_eth: { available: true, programs: 3, last_batch_ms: 20 },
  }));
  db.prepare('INSERT INTO explorer_current VALUES(1,?)').run(current);
  for (const day of [8, 0]) db.prepare('INSERT INTO explorer_records VALUES(?,?,?,?,?,?,?,?,?)')
    .run(current, 'interaction', 'm' + day, Date.parse(then) - day * 86400000, 110 - day, app, program, '', '{}');
  const frozen = JSON.stringify({ number: 5, title: 'Edition & record' });
  db.prepare('INSERT INTO explorer_editions VALUES(?,?,?,?,?)').run(current, 5, 'edition-3', now, frozen);
  await writeFile(join(root, 'index.html'), '<head><title>Default</title><meta property="og:image" content="old"></head>');
  await writeFile(join(root, 'declarations.json'), JSON.stringify({ schema_version: 1, items: [
    { spend_id: 'spend-7', declared_programs: [program], declared_repo: null, declared_url: null, declared_at: then },
  ] }));
  const api = await createReadServer({ database_path: path, publication_root: root, operational_status_path: join(root, 'refresh-status.json'),
    trusted_public_key: [], public_base_url: 'https://example.test', web_root: root });
  const get = async (name: string) => (await api.inject(base + name)).json();
  try {
    expect(await get('pulse')).toEqual({ available: false });
    for (const stale of [true, false]) {
      await writeFile(join(root, 'pulse-status.json'), JSON.stringify({ finalized_block: 500, checked_at: new Date(Date.now() - (stale ? 91 : 89) * 60000) }));
      expect(await get('pulse')).toMatchObject({ available: true, stale, finalized_block: 500 });
    }
    expect(await get('board?capture=' + prior)).toMatchObject({ ecosystem: [], treasury: { free_raw: null, deciding_asks_count: null }, previous_capture: null });
    expect((await api.inject(base + 'board?capture=bad')).statusCode).toBe(400);
    const watch = (items: unknown[]) => writeFile(join(root, 'watchlist.json'), JSON.stringify({ schema_version: 1, items }));
    await watch([{ ...entry, category: 'fake' }]);
    expect((await api.inject(base + 'board')).statusCode).toBe(500);
    await watch([entry]);
    const b = await get('board');
    expect(b).toMatchObject({ edition_number: 5, finalized_block: 120, agents: [{ status: 'woke up', distinct_senders: 1 }],
      ecosystem: [{ messages_14d: null, storage: 'unavailable', status: 'unavailable' }],
      vara_eth: { delta: { programs: 1 }, queue_length: 3 }, treasury: { free_raw: null, funded_spends: [{ post_payout_observed: { messages_to_declared_programs: 1 } }] } });
    expect(b.agents[0].daily).toHaveLength(14);
    const wire = b.wire as { kind: string; at: string }[];
    expect(wire.map(w => w.kind).sort()).toEqual(['batch','decided','listed','opened','paid','post_payout','registration','runtime','wake']);
    expect(wire.map(w => w.at)).toEqual(wire.map(w => w.at).sort().reverse());
    const card = await api.inject(base + 'cards/board.png');
    expect(card.headers['content-type']).toBe('image/png');
    expect([card.rawPayload.readUInt32BE(16), card.rawPayload.readUInt32BE(20)]).toEqual([1200,630]);
    expect(await readFile(join(root, 'cards', current, 'board.png'))).toEqual(card.rawPayload);
    const badge = await api.inject(base + 'badges/program/' + program + '.svg');
    expect(badge.headers['content-type']).toContain('image/svg+xml');
    expect(badge.body).toContain('A&lt;&amp; · 2 messages / 14d · block 120');
    expect((await api.inject(base + 'badges/program/' + app + '.svg')).body).toContain('messages unavailable');
    const rss = await api.inject(base + 'rss.xml');
    expect(rss.headers['content-type']).toContain('application/rss+xml');
    expect(rss.body).toContain('Edition &amp; record');
    expect(rss.body).toContain('Vara &amp; Co added');
    const broadcast = await get('broadcast.json');
    expect(broadcast.calls).toHaveLength(3);
    expect(broadcast).toEqual(await get('broadcast.json'));
    expect(broadcast.cards.board).toContain('board.png?capture=' + current);
    for (const route of ['/board', '/submit']) {
      const page = await api.inject(route);
      expect(page.body).toContain(route === '/board' ? 'Activity on Vara' : 'List a Vara program');
      expect(page.body).toContain('board.png?capture=' + current);
    }
    expect(await get('edition')).toEqual(JSON.parse(frozen));
    const captured = [{ ...entry, onchain: { program_read: 'ok', program: 'Active', account_read: 'failed' } }];
    const next = 'capture_' + '2'.repeat(64);
    insert.run(next, '2026-11-29T06:00:00Z', now, root, JSON.stringify({ programs: {}, watchlist: captured }));
    await watch([]);
    expect((await get('board?capture=' + next)).ecosystem).toMatchObject([
      { name: entry.name, storage: 'Active', messages_14d: null, free_raw: null },
    ]);
  } finally { await api.close(); db.close(); await rm(root, { recursive: true, force: true }); }
});

test('listings stay private, enforce the signature pair, origin and shared rate limit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-listings-'));
  const api = await createIntakeServer({ spool_root: root, rate_limit_secret: Buffer.alloc(32), cors_origin: 'https://example.test' });
  const item = { program_id: program, category: 'grant', name: 'Example', referendum_index: 0 };
  const post = (extra = {}, origin = 'https://example.test') => api.inject({ method: 'POST', url: '/intake/listings', headers: { origin }, payload: { ...item, ...extra } });
  try {
    expect((await post({}, 'https://other.test')).statusCode).toBe(403);
    expect((await post({ signature: '0x1234' })).statusCode).toBe(400);
    expect((await post({ url: 'javascript:example' })).statusCode).toBe(400);
    expect((await post({ signer_address: app, signature: '0x' + 'a'.repeat(128) })).statusCode).toBe(400);
    await cryptoWaitReady();
    const pair = new Keyring({ type: 'sr25519', ss58Format: 137 }).addFromUri('//Alice');
    const signerHex = toHex(pair.publicKey);
    const sig = toHex(pair.sign(listingSignMessage(item)));
    const response = await post({ signer_address: pair.address, signature: sig });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ signature_provided: true, signature_verified: true });
    expect(response.body).not.toContain(pair.address);
    expect(response.body).not.toContain(signerHex);
    const dir = join(root, 'private', 'listings'), file = join(dir, (await readdir(dir))[0]!);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const text = await readFile(file, 'utf8');
    expect(JSON.parse(text)).toMatchObject({ ...item, signature_provided: true, signature_verified: true, signer_hex: signerHex });
    expect(text).not.toContain('127.0.0.1');
    for (let i = 0; i < 4; i++) expect((await post()).statusCode).toBe(202);
    expect((await post()).statusCode).toBe(429);
    expect((await readdir(root)).sort()).toEqual(['private','rate']);
  } finally { await api.close(); await rm(root, { recursive: true, force: true }); }
});
