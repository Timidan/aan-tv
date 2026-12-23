import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { expect, test } from 'vitest';

import { createReadServer } from '../../src/api/server.js';
import { openLiveStore, putFact } from '../../src/live/store.js';
import type { Waiting, WaitingList } from '../../src/live/types.js';

const row = (key: string, since_block: number | null, until_block: number | null): Waiting => ({
  key, kind: key.split(':')[0] as Waiting['kind'], state: 'Open', title: key, who: null, other: null, value: null, since_block, since_ts: null, until_block, until_ts: null, action: null, href: '/', facts: {},
});

test('lists what closes first, then what has waited longest, and never shows a failed reading as nothing waiting', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-waiting-')), path = join(root, 'live.sqlite');
  const db = openLiveStore(path);
  const server = await createReadServer({ live_database_path: path, publication_root: root, operational_status_path: join(root, 'none.json'), trusted_public_key: [], public_base_url: 'http://127.0.0.1', cors_origin: 'http://127.0.0.1' });
  try {
    for (const key of ['bridge', 'validators', 'payouts', 'spends']) putFact(db, key, { block: 90, value: { waiting: [] } });
    putFact(db, 'vouchers', { block: 80, value: { waiting: [row('voucher:open', null, 300), row('voucher:new', 70, null), row('voucher:old', 10, null)] } });
    putFact(db, 'votes', { block: 90, value: { waiting: [row('referendum:1', 60, 200)] } });
    putFact(db, 'vouchers', { error: 'The node did not answer' });
    putFact(db, 'mailbox', { error: 'The node did not answer' });

    const list = (await server.inject('/v1/live/waiting')).json<WaitingList>();
    expect(list.items.map(({ key }) => key)).toEqual(['referendum:1', 'voucher:open', 'voucher:old', 'voucher:new']);
    expect(list).toMatchObject({ block: 80, unread: ['mailbox'], failed: ['voucher'] });
    expect((await server.inject('/v1/live/waiting?kind=mailbox')).statusCode).toBe(503);
    expect((await server.inject('/v1/live/calendar.ics')).statusCode).toBe(503);
  } finally {
    await server.close();
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('leaves a file that is not an index of this version as it is', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-refused-'));
  try {
    for (const version of [0, 1, 2, 3]) {
      const path = join(root, version + '.sqlite'), other = new Database(path);
      other.exec(`CREATE TABLE messages (id TEXT); INSERT INTO messages VALUES ('kept'); PRAGMA user_version = ${version}`);
      expect(() => openLiveStore(path)).toThrow(`(it says version ${version})`);
      expect(other.prepare('SELECT id FROM messages').pluck().all()).toEqual(['kept']);
      other.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
