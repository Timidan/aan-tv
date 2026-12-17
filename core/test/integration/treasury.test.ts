import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createReadServer } from '../../src/api/server.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { deriveTreasury } from '../../src/explorer/treasury.js';

const old = 'capture_' + 'a'.repeat(64), current = 'capture_' + 'b'.repeat(64);
const captured_at = '2026-10-11T00:00:00Z', program = '0x' + 'd'.repeat(64);
const treasury = { account_read: 'ok', account: 'treasury', free_raw: '10000000000000000000', proposal_count: 6, approvals: 1 };
const ongoing = { index: 8, track: 0, state: 'ongoing', proposer: 'A', submitted_block: 90, deciding_since: 91,
  title: 'Build & test', title_source: 'subsquare', tally: { ayes: '0x1000000000000000', nays: '0', support: 25 } };

test('legacy counts and tallies do not imply a grant, payment, voter list or known ask total', () => {
  const t = deriveTreasury({ id: old, captured_at }, { sources: { chain: { finalized_block: 100 } },
    chain: { governance: { referenda: [ongoing] }, treasury } });
  expect(t).toMatchObject({ finalized_block: 100, spend_count: null, spends: [], queued_approvals_count: 1,
    queued_approvals_raw: null, deciding_asks_raw: null, tracks: [{ track_id: 0, name: 'unavailable', ongoing_count: 1 }],
    referenda: [{ amount_raw: null, beneficiary: null, approval_pct: 100, support_pct: null,
      tally: { ayes_raw: '1152921504606846976' }, voter_stats: { source: 'unavailable', distinct_voters: null } }] });
  expect(t.limitations.join(' ')).toContain('unavailable');
});

test('serves capture-bound treasury evidence, declarations, cards and crawler previews', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-treasury-')), path = join(root, 'evidence.sqlite');
  const db = await openEvidenceWriter(path);
  db.exec(await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'));
  const insert = db.prepare('INSERT INTO explorer_captures VALUES(?,?,?,?,?)');
  const chain = { head: { block: 100 }, treasury, governance: { referenda: [ongoing] } };
  insert.run(old, captured_at, captured_at, root, JSON.stringify({ chain }));
  insert.run(current, captured_at, captured_at, root, JSON.stringify({
    programs: { [program]: { registered_at: Date.parse('2026-10-03T00:00:00Z') } },
    chain: { ...chain, supply: { total_issuance_raw: '1000' },
      governance: {
        tracks: [{ track_id: 0, name: 'root', decision_period: 30, confirm_period: 5 }],
        referenda: [
          { ...ongoing, amount_raw: '1000000000000000000', beneficiary: 'B' },
          { index: 6, track: 0, proposer: 'A', state: 'approved', submitted_block: 10, decided_block: 20, amount_raw: '123', beneficiary: 'B' },
        ],
      },
      treasury: { ...treasury, spend_count: 4, approval_indices: [5], proposals: [{ index: 5, amount_raw: '42' }],
        spends: [{ index: 3, referendum_index: 6, payout_block: 30, payout_at: '2026-10-01T00:00:00Z', amount_raw: '123', beneficiary: 'B' }] },
    },
  }));
  db.prepare('INSERT INTO explorer_current VALUES (1,?)').run(current);
  const message = db.prepare("INSERT INTO explorer_records VALUES(?,'interaction',?,?,?,'actor',?,'',?)");
  for (const block of [29, 30, 35, 45, 50, 101]) message.run(current, 'm' + block, Date.parse('2026-10-05T00:00:00Z'), block, program, JSON.stringify({ hidden: block === 50 }));
  message.run(old, 'other', 1, 44, program, '{}');
  db.close();
  await writeFile(join(root, 'index.html'), '<head><title>Default</title><meta name="description" content=""><meta property="og:title" content=""><meta property="og:description" content=""><meta property="og:image" content=""></head>');
  const api = await createReadServer({ database_path: path, publication_root: root, web_root: root, operational_status_path: join(root, 'status.json'), trusted_public_key: [], public_base_url: 'https://example.test' });
  const get = (url: string) => api.inject('/v1/explorer/' + url);
  try {
    const pinned = await get('treasury?capture=' + old);
    expect(pinned.headers['cache-control']).toContain('immutable');
    expect(pinned.json()).toMatchObject({ capture_id: old, spends: [] });
    const d = { declared_at: '2026-09-20T00:00:00Z', declared_programs: [program], declared_repo: 'https://example.test/code', declared_url: null };
    const file = join(root, 'declarations.json');
    await writeFile(file, JSON.stringify({ schema_version: 1, items: [{ ...d, spend_id: 'spend-3' }, { ...d, referendum_index: 8 }] }));
    const t = await get('treasury');
    expect(t.statusCode).toBe(200);
    expect(t.json()).toMatchObject({ capture_id: current, queued_approvals_raw: '42', deciding_asks_count: 1, deciding_asks_raw: '1000000000000000000',
      tracks: [{ name: 'root', paid_raw: '123', referendum_count: 2, spend_count: 2, confirm_period: 5 }] });
    expect(t.json().spends.map((s: { id: string }) => s.id)).toEqual(['spend-3', 'proposal-5', 'ref-8']);
    expect((await get('referenda/8')).json()).toMatchObject({
      referendum: { deadline_block: 121, support_pct: 2.5, treasury_share_pct: 10, requester_history: { prior_approved: 1, prior_awarded_raw: '123' } },
      spend: { id: 'ref-8', status: 'deciding', declared_programs: [program], prior_treasury_count: 1, prior_treasury_raw: '123', post_payout_observed: null },
    });
    expect((await get('grants/proposal-5')).json()).toMatchObject({ grant: { status: 'approved', payout_block: null }, referendum: null });
    const grant = (await get('grants/3')).json();
    expect(grant).toMatchObject({ referendum: { index: 6 }, grant: { id: 'spend-3', status: 'paid', declared_repo: d.declared_repo,
      post_payout_observed: { program_events: 1, days_since_payout: 10, messages_to_declared_programs: 2, last_activity_block: 45, beneficiary_nonce_delta: null } } });
    expect(grant.timeline.map((e: { kind: string }) => e.kind)).toEqual(['submitted', 'decided', 'declaration', 'payout', 'program_event', 'message']);
    expect((await get('grants/spend-3')).json()).toEqual(grant);
    expect((await get('referenda/1.5')).statusCode).toBe(400);
    expect((await get('referenda/6?capture=' + old)).statusCode).toBe(404);
    expect((await get('grants/unknown')).statusCode).toBe(404);
    expect((await get('cards/referendum/9.png')).statusCode).toBe(404);
    for (const name of ['treasury', 'referendum/8']) {
      const card = await get('cards/' + name + '.png?capture=' + current);
      expect(card.statusCode).toBe(200);
      expect(card.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(await readFile(join(root, 'cards', current, name.replace('/', '-') + '.png'))).toEqual(card.rawPayload);
    }
    for (const [route, name] of [['/treasury', 'treasury'], ['/referenda/8', 'referendum/8'], ['/grants/ref-8', 'referendum/8']] as const) {
      const page = await api.inject(route);
      const url = 'https://example.test/v1/explorer/cards/' + name + '.png?capture=' + current;
      expect(page.body).toContain('property="og:image" content="' + url + '"');
      expect(page.body).toContain('name="twitter:image" content="' + url + '"');
      expect(page.body).toContain('Finalized block 100');
      expect(page.body).toContain(route === '/treasury' ? 'Vara Community Treasury' : 'Build &amp; test');
    }
    await writeFile(file, JSON.stringify({ schema_version: 1, items: [d] }));
    expect((await get('treasury')).statusCode).toBe(500);
  } finally { await api.close(); await rm(root, { recursive: true, force: true }); }
});
