import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { expect, test, vi } from 'vitest';

import { createReadServer } from '../../src/api/server.js';
import { decodeBlock, registryFrom, type RawBlock } from '../../src/live/decode.js';
import { indexRun } from '../../src/live/ingest.js';
import { readBridge } from '../../src/live/state/bridge.js';
import type { Head } from '../../src/live/state/rpc.js';
import { openLiveStore } from '../../src/live/store.js';
import type { LiveMessage, LiveMessageDetail, Page, Stretch } from '../../src/live/types.js';

const fixture = (name: string) => readFile(new URL('../fixtures/live/' + name, import.meta.url));

test('reads real blocks newest first and tells answered, failed, expired and not read apart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-live-'));
  const path = join(root, 'live', 'live.sqlite');
  const db = openLiveStore(path);
  const registry = registryFrom('0x' + gunzipSync(await fixture('metadata-20200.scale.gz')).toString('hex'));
  // 38522566: a call is answered and its program writes to a user. 38522585: a call fails. 38522595: the unread message
  // to the user leaves the mailbox, for which the chain reports a "Failed" status of its own.
  const [answered, failed, expired] = (JSON.parse(String(await fixture('blocks.json'))) as RawBlock[]).map((raw) => ({ raw, registry }));
  const broken = { registry, raw: { ...expired!.raw, n: 38522590, events: expired!.raw.events.slice(0, 200) } };
  const log: string[] = [];
  indexRun(db, 38522580, 38522595, [failed!, broken, expired!], (line) => log.push(line));
  indexRun(db, 38522566, 38522579, [answered!], (line) => log.push(line));
  const server = await createReadServer({
    live_database_path: path, publication_root: root, operational_status_path: join(root, 'none.json'), trusted_public_key: [], public_base_url: 'http://127.0.0.1', cors_origin: 'http://127.0.0.1', trust_proxy: ['127.0.0.1'],
  });
  const get = async <T>(url: string) => (await server.inject('/v1/live' + url)).json() as T;
  try {
    expect(log).toEqual([expect.stringMatching(/^Block 38522590 was left out: /)]);
    const stretch = await get<Stretch>('/stretch?from=38522560&to=38522599&n=1');
    expect(stretch.bins).toEqual([{ from_block: 38522560, to_block: 38522599, ok: 2, failed: 1, open: 0 }]);
    expect(stretch.read).toEqual([{ from_block: 38522566, to_block: 38522589 }, { from_block: 38522591, to_block: 38522595 }]);

    const { items } = await get<Page<LiveMessage>>('/messages');
    expect(items.map(({ block, entry, outcome, reason }) => ({ block, entry, outcome, reason }))).toEqual([
      { block: 38522585, entry: 'handle', outcome: 'failed', reason: 'Stopped with an error: action rejected: "settle expired round first"' },
      { block: 38522566, entry: 'sent', outcome: 'sent', reason: null },
      { block: 38522566, entry: 'handle', outcome: 'answered', reason: null },
    ]);
    const detail = await get<LiveMessageDetail>('/messages/' + items[2]!.id);
    expect(detail.children.map((child) => child.id)).toEqual([items[1]!.id]);
    expect(detail.steps.map(({ block, label }) => [block, label])).toEqual([
      [38522566, 'Queued'], [38522566, 'Sent a message'], [38522566, 'Replied'], [38522595, 'A message it sent expired unread'],
    ]);

    // A long answer shrinks for whoever can read it that way, and says the same.
    const plain = await server.inject('/v1/live/messages'), small = await server.inject({ url: '/v1/live/messages', headers: { 'accept-encoding': 'gzip, br' } });
    expect([plain.headers['content-encoding'], small.headers['content-encoding'], small.headers.vary]).toEqual([undefined, 'gzip', 'Origin, Accept-Encoding']);
    expect(gunzipSync(small.rawPayload).toString()).toBe(plain.body);

    // One visitor who asks without end is refused, whatever address it claims to come from; the next one is not.
    const ask = async (from: string) => (await server.inject({ url: '/v1/live/messages', headers: { 'x-forwarded-for': from } })).statusCode;
    const asked: number[] = [];
    for (let i = 0; i < 60; i++) asked.push(await ask(`10.0.0.${i}, 9.9.9.9`));
    expect([asked[0], asked.at(-1), await ask('9.9.9.8')]).toEqual([200, 429, 200]);
  } finally {
    await server.close();
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('says what a message carried only when the calls of a batch leave no doubt', async () => {
  const registry = registryFrom('0x' + gunzipSync(await fixture('metadata-20200.scale.gz')).toString('hex'));
  const raw = (JSON.parse(String(await fixture('blocks.json'))) as RawBlock[])[0]!, at = 1; // gear.sendMessage
  const call = Buffer.from((registry.createType('Extrinsic', raw.extrinsics[at]!) as unknown as { method: { toU8a(): Uint8Array } }).method.toU8a());
  const other = Buffer.from(call);
  other[35]! ^= 1; // another payload to the same program
  const read = (...calls: Buffer[]) => {
    const body = Buffer.concat([Buffer.from([4, 8, 4, calls.length << 2]), ...calls]); // unsigned, Utility.force_batch
    const extrinsics = raw.extrinsics.with(at, '0x' + Buffer.concat([registry.createType('Compact<u32>', body.length).toU8a(), body]).toString('hex'));
    return decodeBlock({ ...raw, extrinsics }, registry).messages.find(({ entry }) => entry === 'handle')!;
  };
  expect([read(call), read(call, call), read(other, call)].map(({ value }) => value)).toEqual(['5000000000000', '5000000000000', null]);
  // The chain takes a set in any order and the library sorts it: a stranger's call must not take the block out of the index.
  const amount = Buffer.concat([Buffer.from([1]), Buffer.alloc(15)]), voucher = Buffer.concat([Buffer.from([107, 0]), Buffer.alloc(32, 9), amount, Buffer.from([1, 8]), Buffer.alloc(32, 2), Buffer.alloc(32, 1), Buffer.from([0, 64, 56, 0, 0])]); // gearVoucher.issue for programs 2 and 1
  expect(read(voucher, call)).toMatchObject({ value: null, extrinsic: expect.stringMatching(/^0x/) });
});

test('finds every bridge message that is not stored, or fails', async () => {
  const metadata = '0x' + gunzipSync(await fixture('metadata-20200.scale.gz')).toString('hex'), id = (n: number) => '0x' + n.toString(16).padStart(64, '0');
  const little = (n: number, bytes: number) => Buffer.from(n.toString(16).padStart(2 * bytes, '0'), 'hex').reverse().toString('hex'), key = (name: string) => '0x' + Buffer.from(name).toString('hex');
  let silent = 10; // Message n was queued in block 10n + 10. This block does not show it.
  const events = (block: number) => block === silent ? '0x00' : `0x04026e04${little(block / 10 - 1, 32)}${id(7).slice(2)}${'11'.repeat(20)}00${id(block).slice(2)}00`;
  const state = (name: string, block: number) => name === key('gearEthBridge.messageNonce') ? '0x' + little(Math.floor(block / 10), 32) : name.startsWith('0x26aa') ? events(block) : name === key('gearEthBridge.destinationBinding') ? null : '0x' + little(1, 8);
  const version = { specName: 'vara', implName: 'vara', authoringVersion: 1, specVersion: 20200, implVersion: 1, apis: [], transactionVersion: 1 };
  const answer = (method: string, params: unknown[]): unknown => ({
    chain_getBlockHash: () => id(params[0] as number), state_getStorage: () => state(params[0] as string, Number(params[1])), state_getMetadata: () => metadata, state_getRuntimeVersion: () => version,
    chain_getHeader: () => ({ parentHash: id(1), number: '0x1', stateRoot: id(0), extrinsicsRoot: id(0), digest: { logs: [] } }), system_chain: () => 'Vara', system_properties: () => ({}), rpc_methods: () => ({ methods: [] }),
    eth_call: () => id(1), eth_getBlockByNumber: () => ({ timestamp: '0x1' }),
  } as Record<string, () => unknown>)[method]!();
  vi.stubGlobal('fetch', async (_url: string, { body }: { body: string }) => Response.json((JSON.parse(body) as { id: number; method: string; params: unknown[] }[]).map((asked) => ({ id: asked.id, result: answer(asked.method, asked.params) }))));
  const values: Record<string, object> = { destinationBinding: { toHex: () => '0x' + '22'.repeat(20) }, messageNonce: { toString: () => '3' }, queueId: { toNumber: () => 0 }, paused: { toJSON: () => false } };
  const head = { block: 45, item: (name: string) => Object.assign(async () => values[name.split('.')[1]!], { key: () => key(name) }) } as unknown as Head;
  const nonces = ({ items }: Awaited<ReturnType<typeof readBridge>>) => items.map(({ transfer }) => [transfer.nonce, transfer.block]);
  try {
    await expect(readBridge(head, null)).rejects.toThrow('Of 3 new bridge messages, 2 were found');
    silent = 0;
    const whole = await readBridge(head, null);
    expect(nonces(whole)).toEqual([[2, 30], [1, 20], [0, 10]]);
    expect(nonces(await readBridge(head, { ...whole, items: whole.items.filter(({ transfer }) => transfer.nonce !== 1) }))).toEqual([[2, 30], [1, 20], [0, 10]]);
  } finally {
    vi.unstubAllGlobals();
  }
});
