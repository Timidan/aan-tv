import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { createReadServer } from '../../src/api/server.js';
import { KNOWN } from '../../src/live/names.js';
import { back, markRead, openLiveStore, putFact } from '../../src/live/store.js';
import type { Deeds } from '../../src/live/types.js';

const id = (n: number) => '0x' + n.toString(16).padStart(64, '0'), pool = [...KNOWN].find(([, { label }]) => label.endsWith('pool'))![0];

test('puts a known request into words, also for a program with the same code, and leaves the rest unpublished', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-deeds-')), path = join(root, 'live.sqlite'), db = openLiveStore(path);
  const server = await createReadServer({ live_database_path: path, publication_root: root, operational_status_path: join(root, 'none.json'), trusted_public_key: [], public_base_url: 'http://127.0.0.1', cors_origin: 'http://127.0.0.1' });
  const read = (query: string) => server.inject('/v1/live/deeds?' + query);
  try {
    expect((await read('days=1')).statusCode).toBe(503);
    putFact(db, 'head', { block: 200, value: { ts: 600_000 } });
    markRead(db, 51, 200);
    db.prepare("INSERT INTO programs VALUES (?, 'code', 'active', 1, NULL, 1), (?, 'code', 'active', 1, NULL, 1)").run(pool, id(8));
    const add = db.prepare("INSERT INTO messages (id, rev, block, idx, ts, sender, recipient, entry, method, outcome, reason) VALUES (?, 1, ?, 0, 0, ?, ?, ?, ?, ?, ?)");
    const swap = 'Pair.SwapExactTokensForTokens';
    add.run(id(101), 60, id(1), pool, 'handle', swap, 'done', null); // before the stretch
    add.run(id(102), 110, id(1), pool, 'handle', swap, 'done', null);
    add.run(id(103), 120, id(2), id(8), 'handle', swap, 'failed', 'Unexpected service: 0x56'); // the same code as the pool
    add.run(id(104), 130, id(2), id(9), 'handle', swap, 'failed', 'Unexpected service: 0x'); // a stranger's program can call anything a swap
    add.run(id(105), 140, id(9), id(1), 'sent', null, 'sent', null);
    add.run(id(106), 150, id(9), id(0), 'event', null, 'sent', null);

    const answer = (await read('from=101&to=150')).json<Deeds>();
    expect(answer).toMatchObject({ total: 4, before: { total: 1 }, reasons: [{ text: 'Unexpected service: 0x…', count: 2, last_id: id(104) }] });
    expect(answer.deeds.map(({ key, count, senders, failed, programs }) => [key, count, senders, failed, programs])).toEqual([['swap', 2, 2, 1, 2], ['wrote', 1, 1, 0, 1], ['unpublished', 1, 1, 1, 1]]);
    expect(answer.bins.map(({ count, failed, by, blocks }) => [count, failed, by, blocks])).toEqual([[4, 2, { swap: 2, unpublished: 1, wrote: 1 }, [110, 140]]]);
    expect((await read('from=1&to=150')).json<Deeds>()).toMatchObject({ before: null, bin_ms: 3_600_000 });
    expect((await read('from=51&to=150')).json<Deeds>().before).toBeNull();
    expect((await read('day=1970-01-01')).json<Deeds>()).toMatchObject({ from_block: 0, to_block: 200, total: 5 });
    expect(await Promise.all(['day=1970-01-02', 'day=1970-02-30', 'to=9007199254740991'].map(async (query) => (await read(query)).statusCode))).toEqual([400, 400, 400]);
    expect((await read(`from=101&to=150&address=${id(1)}`)).json<Deeds>()).toMatchObject({ total: 2, before: { total: 1 }, deeds: [{ key: 'wrote', count: 1 }, { key: 'swap', count: 1 }] });
  } finally {
    await server.close();
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('goes back by the clock, not by a number of blocks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-back-')), db = openLiveStore(join(root, 'live.sqlite'));
  try {
    const add = db.prepare("INSERT INTO blocks (block, hash, ts) VALUES (?, ?, ?)");
    // a block every 6 seconds up to 200, then one every 3 seconds
    for (let block = 100; block <= 300; block += 1) add.run(block, id(block), 1_000 * (block <= 200 ? block * 6 : 1_200 + (block - 200) * 3));
    expect(back(db, 300, 300_000)).toBe(201);
    expect(back(db, 200, 300_000)).toBe(151);
  } finally {
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});
