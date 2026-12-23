import { setTimeout as sleep } from 'node:timers/promises';
import { inflateRawSync } from 'node:zlib';

import type Database from 'better-sqlite3';

import { decodeBlock, registryFrom, type BlockRows, type RawBlock, type Registry } from './decode.js';
import { Endpoint, NoAnswer, once } from './state/rpc.js';
import { nameMessages, putFact, saveCode, saveRun, type Range } from './store.js';
import { addTurns, follows, madeIn, makerOf, signed, turns, validatorsIn } from './turns.js';
import type { Hex } from './types.js';

const EVENTS = '0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7';
const NOW = '0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb';
const RUNTIME = '0x26aa394eea5630e07c48ae0c9558cef7f9cce9c888469bb1a0dceaa129672ef8'; // System.LastRuntimeUpgrade
const NUMBER = '0x26aa394eea5630e07c48ae0c9558cef702a5c1b19ab7a04f536c519aca4983ac'; // System.Number
const PARENT = '0x26aa394eea5630e07c48ae0c9558cef78a42f33323cb5ced3b44dd825fda9fcc'; // System.ParentHash
const GEAR_BLOCK = '0xe761a2ee935954f778456f072d79b637f0fc3df6a33d41b76c6762e99d16c138';
const DIGEST = '0x26aa394eea5630e07c48ae0c9558cef799e7f93fc6a98f0874fd057f111c4d2d'; // System.Digest
const VALIDATORS = '0xcec5070d609dd3497f72bde07fc96ba088dcde934c658227ee1dfafcd6e16903'; // Session.Validators
const ERA = '0x5f3e4907f716ac89b6347d15ececedca487df464e44a534ba6b0cbb32407b587'; // Staking.ActiveEra
const POINTS = '0x5f3e4907f716ac89b6347d15ececedca80cc6574281671b299c1727d7ac68cab'; // Staking.ErasRewardPoints
const CODES = '0x21e18623b1f0110bfe78526b5fa5629cd4d20c8817526c2012606e6aa04c60f6'; // GearProgram.OriginalCodeStorage
const BLOCKS_A_DAY = 28_800;
const BATCH = 48; // blocks in a run: one question about each fits in one request
const TRIES = 3; // for a block the node cannot give, before the others go on without it
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** The events of a block where only the chain's own upkeep ran: its two extrinsics succeeded, after a fee was shared out or not. A compact number says in its first digit pair how long it is. */
const COMPACT = '(?:.[048c]|.[159d]..|.[26ae].{6}|03.{8}|07.{10}|0b.{12})';
const QUIET = new RegExp(`^0x(?:08|0c020e06.{64}00)00000000000000${COMPACT}{2}0[0-2]0[01]0000010000000000${COMPACT}{2}0[0-2]0[01]00$`.replaceAll('.', '[0-9a-f]'));
const QUIET_IN = new Set([20101, 20200]); // the runtimes that write it so. In any other one every block is read whole
const HASH = /^0x[0-9a-f]{64}$/, TIME = /^0x[0-9a-f]{16}$/, COUNT = /^0x[0-9a-f]{8}$/, UPGRADE = /^0x(?:[0-9a-f]{2}){5,64}$/;
const IDL_LIMIT = 131_072;

/** What the start of the chain state says at the newest block that was read. */
export interface Head { ts: number; spec_version: number; gear_lag: number }

const bytes = (hex: Hex) => Buffer.from(hex.slice(2), 'hex');
/** Something a node answered, looked at before anything is worked out from it. */
function checked(answer: unknown, shape: RegExp): Hex {
  if (typeof answer !== 'string' || !shape.test(answer)) throw new Error('The archive node gave an answer that cannot be right');
  return answer;
}
export const timeOf = (now: Hex) => Number(bytes(now).readBigUInt64LE());
const specOf = (upgrade: Hex) => { const raw = bytes(upgrade); return raw[0]! & 2 ? raw.readUInt32LE() >>> 2 : raw.readUInt16LE() >> 2; };

/** Decodes a run of blocks and commits it. A block that cannot be decoded stays unread, like the `missing` ones the node did not give. Returns the rows and all of those blocks. */
export function indexRun(db: Database.Database, from: number, to: number, blocks: { raw: RawBlock; registry: Registry }[], log: (line: string) => void, missing: number[] = []): { rows: BlockRows[]; failed: number[] } {
  const rows: BlockRows[] = [], failed = [...missing];
  for (const { raw, registry } of blocks) {
    try {
      rows.push(decodeBlock(raw, registry));
    } catch (error) {
      failed.push(raw.n);
      // The message can quote bytes a stranger wrote.
      log(`Block ${raw.n} was left out: ${(error as Error).message.replace(/0x[0-9a-f]{65,}/gi, '(bytes)').slice(0, 160)}`);
    }
  }
  saveRun(db, from, to, rows, failed);
  return { rows, failed };
}

/** The newest blocks, at most `most` of them, that are neither read nor known to be unreadable. */
function unreadRun(db: Database.Database, oldest: number, newest: number, unreadable: Set<number>, most: number): Range | null {
  const ranges = db.prepare('SELECT * FROM ranges WHERE from_block <= ? AND to_block >= ? ORDER BY to_block DESC').all(newest, oldest) as Range[];
  const inside = (block: number) => ranges.find((range) => range.from_block <= block && block <= range.to_block);
  let to = newest;
  for (let range = inside(to); range || unreadable.has(to); range = inside(to)) to = (range?.from_block ?? to) - 1;
  if (to < oldest) return null;
  let from = to;
  while (from > oldest && from > to - most + 1 && !inside(from - 1) && !unreadable.has(from - 1)) from -= 1;
  return { from_block: from, to_block: to };
}

/** Follows the finalized head and, in the time between two blocks, reads history down to `days` and whatever is missing between the blocks that were read. */
export function startIngest(db: Database.Database, { rpc, days, log }: { rpc: string; days: number; log: (line: string) => void }): () => void {
  let stopped = false;
  const registries = new Map<number, Registry>();
  const unreadable = new Set<number>(), tries = new Map<number, number>(); // blocks left out until the next hour, and how often the node could not give one
  const node = new Endpoint(rpc, 45_000, 1), library = new Endpoint(rpc, 45_000, 1); // hundreds of interfaces do not hold up a block
  let codesAt = 0, readingCodes = false; // when to look for new code
  let silent = false; // whether the makers of blocks could not be read the last time

  const ask = <T = Hex>(calls: [method: string, params: unknown[]][], from = node) => Promise.all(calls.map(([method, params]) => from.send<T>(method, params)));

  async function registryAt(spec: number, parent: Hex): Promise<Registry> {
    let registry = registries.get(spec);
    if (!registry) {
      const [metadata] = await ask([['state_getMetadata', [parent]]]);
      registry = registryFrom(metadata!);
      registries.set(spec, registry);
    }
    return registry;
  }

  /** One block as the node gives it, or only its state when nothing but the chain's own upkeep ran in it. The state names the block and the one before, so an answer about another block never passes. */
  async function readBlock(n: number, hashAt: (n: number) => Promise<Hex>, newest: boolean) {
    const [before, hash] = await Promise.all([hashAt(n - 1), hashAt(n)]);
    const [answer] = await ask<{ changes: [Hex, unknown][] }[]>([['state_queryStorageAt', [[EVENTS, NUMBER, PARENT, NOW, RUNTIME, GEAR_BLOCK, ...newest ? [DIGEST, VALIDATORS, ERA] : []], hash]]]);
    const values = new Map(answer![0]!.changes), number = (key: Hex) => bytes(checked(values.get(key), COUNT)).readUInt32LE();
    const other = () => new Error('The archive node answered with another block than ' + n);
    if (number(NUMBER) !== n || values.get(PARENT) !== before) throw other();
    const state = { n, hash, events: checked(values.get(EVENTS), /^0x/), ts: timeOf(checked(values.get(NOW), TIME)), spec: specOf(checked(values.get(RUNTIME), UPGRADE)), parent: before, gear: number(GEAR_BLOCK), values };
    if (QUIET_IN.has(state.spec) && QUIET.test(state.events)) return state;
    const [body] = await ask<{ block: { header: { parentHash: Hex; number: Hex }; extrinsics: Hex[] } }>([['chain_getBlock', [hash]]]), { header, extrinsics } = body!.block;
    if (Number(header.number) !== n || header.parentHash !== before) throw other();
    if (!Array.isArray(extrinsics)) throw new Error('The archive node gave no extrinsics');
    return { ...state, extrinsics };
  }

  /** Reads and commits one run. `head` is the finalized hash when the run ends at the head. */
  async function readRun({ from_block: from, to_block: to }: Range, head: Hex | null): Promise<void> {
    const hashAt = once(async (n: number) => checked((await ask<unknown>([['chain_getBlockHash', [n]]]))[0], HASH));
    if (head && await hashAt(to) !== head) throw new Error('The archive node is behind its own head');
    const missing = new Map<number, Error>();
    const read = (await Promise.all(Array.from({ length: to - from + 1 }, (_, index) => readBlock(from + index, hashAt, !!head).catch((error: Error) => {
      if (error instanceof NoAnswer) throw error;
      missing.set(from + index, error);
      return null;
    })))).filter((block) => !!block);
    for (const n of missing.keys()) tries.set(n, (tries.get(n) ?? 0) + 1);
    const [first] = missing;
    if ([...missing.keys()].some((n) => tries.get(n)! < TRIES)) throw first![1];
    if (first) log(`${missing.size} blocks up to ${Math.max(...missing.keys())} were left out: ${first[1].message}`);
    const blocks: Parameters<typeof indexRun>[3] = [];
    for (const block of read) if ('extrinsics' in block) blocks.push({ raw: block, registry: await registryAt(block.spec, block.parent) });
    let saved: BlockRows[] = [];
    db.transaction(() => {
      const { rows, failed } = indexRun(db, from, to, blocks, log, [...missing.keys()]), last = read.at(-1);
      for (const block of failed) unreadable.add(block);
      if (head && last && !failed.includes(to)) putFact(db, 'head', { block: to, value: { ts: last.ts, spec_version: last.spec, gear_lag: to - last.gear } satisfies Head });
      if (rows.some((block) => block.activity.some((row) => row.kind === 'code_uploaded'))) codesAt = 0;
      saved = rows;
    })();
    if (head && read.length) await noteTurns(read, saved, head);
  }

  /** Notes who made the newest blocks. The blocks are kept by then, so a failure here never holds them up. */
  async function noteTurns(read: Awaited<ReturnType<typeof readBlock>>[], rows: BlockRows[], hash: Hex): Promise<void> {
    try {
      const said = (from: Map<Hex, unknown>, key: Hex) => checked(from.get(key), /^0x(?:[0-9a-f]{2})+$/), last = read.at(-1)!.values;
      const blocks = read.map((block) => ({
        block: block.n, ts: block.ts, by: makerOf(said(block.values, DIGEST), validatorsIn(said(block.values, VALIDATORS))),
        transactions: 'extrinsics' in block ? block.extrinsics.filter(signed).length : 0,
        messages: rows.find(({ n }) => n === block.n)?.messages.filter(({ entry }) => entry !== 'event').length ?? 0,
      }));
      const era = bytes(said(last, ERA)).readUInt32LE();
      let made: Map<Hex, number> | null = null;
      if (era !== turns.era || !follows(blocks)) {
        const index = Buffer.alloc(4);
        index.writeUInt32LE(era);
        const [keys] = await ask<Hex[]>([['state_getKeysPaged', [POINTS, 200, null, hash]]]), key = keys!.find((one) => one.endsWith(index.toString('hex')));
        made = key ? madeIn(said(new Map([[key, (await ask<unknown>([['state_getStorage', [key, hash]]]))[0]]]), key)) : new Map();
      }
      addTurns(blocks, validatorsIn(said(last, VALIDATORS)), era, made);
      silent = false;
    } catch (error) {
      if (!silent) log('Who made the newest blocks could not be read: ' + (error as Error).message.slice(0, 160));
      silent = true;
    }
  }

  /** Reads the interface text of every code that was not looked at yet, as of one final block, and names the calls that were waiting for it. A code without a text is asked again after a day: an answer can be wrong. */
  async function readCodes(at: Hex): Promise<void> {
    const ids: Hex[] = [];
    for (let last: string | null = null, more = true; more && !stopped;) {
      const keys: string[] = await library.send<string[]>('state_getKeysPaged', [CODES, 1000, last, at]), end: string | null = keys.at(-1) ?? null;
      if (end && last && end <= last) throw new Error('The archive node repeats its list of codes');
      ids.push(...keys.map((key) => '0x' + key.slice(-64)));
      last = end;
      more = keys.length === 1000;
    }
    const known = new Set(db.prepare('SELECT id FROM codes WHERE idl IS NOT NULL OR checked_at > ?').pluck().all(Date.now() - DAY));
    const fresh = ids.filter((id) => !known.has(id));
    if (stopped) return;
    const sections = await ask<unknown>(fresh.map((id) => ['gear_readWasmCustomSection', [id, 'sails:idl', at]]), library);
    const texts = sections.map(interfaceText);
    if (stopped) return;
    db.transaction(() => {
      fresh.forEach((id, index) => saveCode(db, id, texts[index]!));
      nameMessages(db);
    })();
    if (fresh.length) log(`Read ${fresh.length} codes, ${texts.filter(Boolean).length} publish an interface`);
  }

  async function follow(): Promise<void> {
    let filling = true, size = BATCH, asked = 0, head = 0, hash = '', again = Date.now() + HOUR;
    while (!stopped) {
      try {
        if (Date.now() - asked >= 2_000) {
          // Without a hash the node would answer for its newest block, which is not final yet.
          const newest = checked(await node.send('chain_getFinalizedHead', []), HASH);
          const { number } = await node.send<{ number: Hex }>('chain_getHeader', [newest]);
          [hash, head, asked] = [newest, Number(checked(number, /^0x[0-9a-f]{1,8}$/)), Date.now()];
        }
        if (Date.now() >= again) {
          if (unreadable.size) { log(`Trying ${unreadable.size} blocks again that could not be read`); unreadable.clear(); registries.clear(); }
          again = Date.now() + HOUR;
        }
        if (!readingCodes && Date.now() >= codesAt) {
          // On its own clock: when it fails the blocks go on.
          [codesAt, readingCodes] = [Date.now() + HOUR, true];
          readCodes(hash).catch((error: Error) => { codesAt = Date.now() + 60_000; log('The published interfaces could not be read: ' + error.message); }).finally(() => { readingCodes = false; });
        }
        // The window moves on, but a block that is missing above the oldest one that was read is always tried again.
        const first = db.prepare('SELECT min(from_block) FROM ranges').pluck().get() as number | null;
        const oldest = Math.min(first ?? Infinity, head - days * BLOCKS_A_DAY + 1), run = unreadRun(db, oldest, head, unreadable, size);
        if (run) {
          await readRun(run, run.to_block === head ? hash : null);
        } else if (filling) {
          log(`Every block from ${oldest} to ${head} is read${unreadable.size ? `, but ${unreadable.size} could not be read` : ''}`);
          filling = false;
        }
        size = BATCH;
        if (!run) await sleep(2_000);
      } catch (error) {
        log('Reading paused for five seconds: ' + (error as Error).message);
        size = Math.ceil(size / 2); // a run of very full blocks can be more than the node will answer at once
        await sleep(5_000);
      }
    }
  }

  void follow();
  return () => { stopped = true; };
}

/** An interface section is a version byte, a byte that says whether the text is compressed, and the text. Null when there is no text to read in it. */
function interfaceText(answer: unknown): string | null {
  try {
    const section = bytes(checked(answer, /^0x/)), text = section[1]! & 1 ? inflateRawSync(section.subarray(2), { maxOutputLength: IDL_LIMIT }) : section.subarray(2, IDL_LIMIT);
    return new TextDecoder('utf-8', { fatal: true }).decode(text) || null;
  } catch {
    return null;
  }
}
