import { setTimeout as sleep } from 'node:timers/promises';

import { ApiPromise, HttpProvider, Keyring } from '@polkadot/api';

import type { Hex } from '../types.js';

const BATCH = 50;
const BLOCKS_A_DAY = 28_800;
const NOW = '0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb'; // Timestamp.Now

/** No usable answer to a whole request, as opposed to a refusal of one question in it. */
export class NoAnswer extends Error {}

interface Answer { id: number; result?: unknown; error?: { message: string } }

/** A JSON-RPC address. Calls made at the same time travel together: at most 50 in a request, one request at a time. */
export class Endpoint extends HttpProvider {
  #queue: { method: string; params: unknown[]; resolve: (value: never) => void; reject: (error: Error) => void }[] = [];
  #busy = false;

  constructor(readonly url: string, readonly timeout = 60_000, readonly tries = 4) { super(url); }

  /** The library waits for connection events, which HTTP does not have. */
  override on(): () => void { return () => undefined; }

  override send<T>(method: string, params: unknown[]): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.#queue.push({ method, params, resolve, reject });
      if (!this.#busy) { this.#busy = true; setImmediate(() => void this.#drain()); }
    });
  }

  async #drain(): Promise<void> {
    while (this.#queue.length) {
      const calls = this.#queue.splice(0, BATCH);
      try {
        const answers = new Map((await this.#post(calls.map(({ method, params }, id) => ({ jsonrpc: '2.0', id, method, params })))).map((answer) => [answer.id, answer]));
        calls.forEach(({ method, resolve, reject }, id) => {
          const answer = answers.get(id);
          if (!answer || answer.error || answer.result === undefined) reject(new Error(`${method}: ${answer?.error?.message.slice(0, 160) ?? 'no answer'}`));
          else resolve(answer.result as never);
        });
      } catch (error) {
        for (const { reject } of calls) reject(new NoAnswer((error as Error).message));
      }
    }
    this.#busy = false;
  }

  async #post(body: object[]): Promise<Answer[]> {
    const { host } = new URL(this.url);
    for (let left = this.tries, wait = 1_000; ; wait *= 4) {
      try {
        const response = await fetch(this.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeout) }).catch(() => { throw new Error(host + ' cannot be reached'); });
        if (!response.ok) throw new Error(`${host} answered ${response.status}`);
        const answers = await response.json() as Answer[];
        if (!Array.isArray(answers)) throw new Error(`${host} refused the request`);
        const ids = new Set(answers.map((answer) => answer?.id));
        if (answers.length !== body.length || body.some((_, id) => !ids.has(id))) throw new Error(`${host} did not answer each question once`);
        return answers;
      } catch (error) {
        if (!--left) throw error;
        await sleep(wait);
      }
    }
  }
}

export const vara = new Endpoint('https://rpc.vara.network');
export const archive = new Endpoint('https://archive-rpc.vara.network');
export const ethereum = new Endpoint('https://ethereum-rpc.publicnode.com');

/** The parts of a decoded chain value used here; the library types all of them as a bare codec. */
export interface Value {
  toHex(): Hex; toString(): string; toNumber(): number; toBigInt(): bigint; toJSON(): unknown; toHuman(): unknown;
  isNone: boolean; unwrap(): Value; type: string; inner: Value; get(field: string): Value;
}
interface Item {
  (...args: unknown[]): Promise<Value>;
  key(...args: unknown[]): Hex;
  multi(keys: unknown[]): Promise<Value[]>;
  entries(...args: unknown[]): Promise<[{ args: Value[] }, Value][]>;
}

export interface Head {
  api: ApiPromise;
  at: Awaited<ReturnType<ApiPromise['at']>>;
  block: number;
  ts: number;
  /** Measured over the last day. */
  block_ms: number;
  item(name: string): Item;
}

export const connect = (endpoint: Endpoint) => ApiPromise.create({ provider: endpoint as never, throwOnConnect: true, noInitWarn: true });

let client: Promise<ApiPromise> | undefined;
let pace: { until: number; block_ms: number } | undefined;

const library = () => client ??= connect(vara).catch((error: Error) => { client = undefined; throw new Error(error.message.replace(/^FATAL: [^:]*: /, '')); });

/** The newest finalized block, with its state decoded by its own runtime. */
export async function readHead(): Promise<Head> {
  const api = await library(), at = await api.at(await vara.send<Hex>('chain_getFinalizedHead', []));
  const item = (name: string) => {
    const [pallet, field] = name.split('.') as [string, string], found = at.query[pallet]?.[field];
    if (!found) throw new Error('The chain no longer has ' + name);
    return found as unknown as Item;
  };
  const [block, ts] = (await Promise.all([item('system.number')(), item('timestamp.now')()])).map((value) => value.toNumber()) as [number, number];
  if (!pace || pace.until < ts) pace = { until: ts + 3_600_000, block_ms: (ts - (await timesOf([block - BLOCKS_A_DAY])).get(block - BLOCKS_A_DAY)!) / BLOCKS_A_DAY };
  return { api, at, block, ts, block_ms: pace.block_ms, item };
}

/** An estimate of when a block to come will be made. */
export const timeOf = (head: Head, block: number) => Math.round(head.ts + (block - head.block) * head.block_ms);

const keyring = new Keyring({ ss58Format: 137 });
export const ss58 = (id: Hex) => keyring.encodeAddress(id);
/** The form the site shows an address in. */
export const shortId = (id: Hex) => `${id.slice(0, 6)}…${id.slice(-4)}`;

/** The account an address names, whichever network it was written for. */
export function accountOf(address: string): Hex | null {
  try {
    const id = Buffer.from(keyring.decodeAddress(address));
    return id.length === 32 ? '0x' + id.toString('hex') : null;
  } catch {
    return null;
  }
}

/** Digits as the site writes them: 14,030. */
export const grouped = (number: number, digits: Intl.NumberFormatOptions = {}) => number.toLocaleString('en-US', digits);
/** An amount for a sentence: at most two decimals, or two figures when those would hide it. */
export function amountText(raw: bigint, decimals: number, unit: string): string {
  const amount = Number(raw) / 10 ** decimals;
  return `${grouped(amount, amount < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 })}\u00a0${unit}`;
}
export const varaText = (planck: bigint) => amountText(planck, 12, 'VARA');

/** Visitors' questions have their own queue, so that a long reading does not hold them up. Nobody waits longer than three seconds. */
const PATIENCE = 3_000, LOOKUPS = 100, BALANCE_AGE = 30_000, BALANCES = 1_000;
const desk = new Endpoint('https://rpc.vara.network', PATIENCE, 1);
/** What an account has free and reserved, how much of it is free, and its share in a staking pool: null when it has none, undefined when that was not read. */
export interface Holding { balance: string; free: string; pool: { id: number; staked: string; rewards: string; leaving: { era: number; amount: string }[] } | null | undefined }
interface Asked { until: number; read: Promise<Holding | null> }
const holdings = new Map<Hex, Asked>();
let looking = 0, newest: { until: number; hash: Promise<Hex> } | undefined;

async function readHolding(id: Hex, until: number): Promise<Holding> {
  const { system, nominationPools } = (await library()).query, key = system!.account!.key(id), share = nominationPools!.poolMembers!.key(id);
  if (!newest || newest.until < Date.now()) newest = { until: Date.now() + PATIENCE, hash: desk.send<Hex>('chain_getFinalizedHead', []) };
  const hash = await newest.hash;
  if (Date.now() > until || !hash) throw new Error('Too late');
  const worked = (call: string) => desk.send<Hex | null>('state_call', ['NominationPoolsApi_' + call, id, hash]);
  const [raw, pool] = await Promise.all([
    desk.send<Hex | null>('state_getStorage', [key, hash]),
    Promise.all([desk.send<Hex | null>('state_getStorage', [share, hash]), worked('pending_rewards'), worked('member_total_balance')]).then(([member, rewards, whole]) => member ? shareOf(member, rewards, whole) : null).catch(() => undefined),
  ]);
  const [free, kept] = raw ? [uint('0x' + raw.slice(34, 66)), uint('0x' + raw.slice(66, 98))] : [0n, 0n]; // behind four counters
  return { balance: String(free + kept), free: String(free), pool };
}

/** A share as the chain stores it: the pool, points, a counter of rewards, and what is on its way out by the era it comes free. */
export function shareOf(member: Hex, rewards: Hex | null, whole: Hex | null): NonNullable<Holding['pool']> {
  const at = (from: number, size: number) => uint(`0x${member.slice(2 + 2 * from, 2 + 2 * (from + size))}`);
  const parts = Number(at(36, 1)) / 4, leaving = Array.from({ length: Math.floor(parts) }, (_, place) => ({ era: Number(at(37 + 20 * place, 4)), amount: at(41 + 20 * place, 16) }));
  if (member.length !== 2 + 2 * (37 + 20 * parts) || rewards?.length !== 34 || whole?.length !== 34) throw new Error('A share in a pool came in another shape');
  const staked = uint(whole) - leaving.reduce((sum, { amount }) => sum + amount, 0n); // a validator that is punished would make a part on its way out worth less; Vara has punished none
  return {
    id: Number(at(0, 4)), staked: String(staked > 0n ? staked : 0n), rewards: String(uint(rewards)),
    leaving: leaving.map(({ era, amount }) => ({ era, amount: String(amount) })),
  };
}

/** What an account holds, kept for half a minute. Null when the node does not say so in time or too many others are being looked up. */
export function holdingOf(id: Hex): Promise<Holding | null> {
  let known = holdings.get(id);
  if (!known || known.until <= Date.now()) {
    if (looking >= LOOKUPS) return Promise.resolve(null);
    looking += 1;
    // It counts as known until it is answered, so nobody asks twice at the same time.
    const asked: Asked = known = { until: Infinity, read: readHolding(id, Date.now() + PATIENCE).then((holding) => { asked.until = Date.now() + BALANCE_AGE; return holding; }, () => {
      if (holdings.get(id) === asked) holdings.delete(id);
      return null;
    }).finally(() => { looking -= 1; }) };
    holdings.delete(id);
    holdings.set(id, known);
    if (holdings.size > BALANCES) holdings.delete(holdings.keys().next().value!);
  }
  return Promise.race([known.read, sleep(PATIENCE, null, { ref: false })]);
}

/** A number as the chain stores it, lowest byte first. */
export const uint = (raw: Hex | null) => raw ? BigInt('0x' + Buffer.from(raw.slice(2), 'hex').reverse().toString('hex')) : 0n;

/** Asks the same question once. */
export function once<Args extends (string | number | undefined)[], T>(ask: (...args: Args) => Promise<T>): (...args: Args) => Promise<T> {
  const asked = new Map<string, Promise<T>>();
  return (...args) => {
    const id = args.join();
    if (!asked.has(id)) asked.set(id, ask(...args));
    return asked.get(id)!;
  };
}

/** Without a hash a node answers for its newest block, so a node that is behind must not be asked. */
export async function hashOf(block: number): Promise<Hex> {
  const hash = await archive.send<Hex | null>('chain_getBlockHash', [block]);
  if (!hash || !/^0x[0-9a-f]{64}$/.test(hash)) throw new Error('The archive node has no block ' + block);
  return hash;
}

/** Stored values at past blocks, from the archive node. */
export function stateAt(points: { block: number; key: Hex }[]): Promise<(Hex | null)[]> {
  const hash = once(hashOf), read = once(async (block: number, key: Hex) => archive.send<Hex | null>('state_getStorage', [key, await hash(block)]));
  return Promise.all(points.map(({ block, key }) => read(block, key)));
}

const times = new Map<number, number>();

/** When past blocks were made. */
export async function timesOf(blocks: number[]): Promise<Map<number, number>> {
  const known = new Map(blocks.map((block) => [block, times.get(block)]));
  const missing = [...known.keys()].filter((block) => known.get(block) === undefined);
  if (times.size > 10_000) times.clear();
  (await stateAt(missing.map((block) => ({ block, key: NOW })))).forEach((raw, index) => {
    if (!raw) throw new Error('The archive node has no time for block ' + missing[index]);
    known.set(missing[index]!, Number(uint(raw)));
    times.set(missing[index]!, Number(uint(raw)));
  });
  return known as Map<number, number>;
}

export interface Question { key: Hex; before: number; by: number; holds: (raw: Hex | null) => boolean }

/** The first block where each question holds. It must not hold at `before` and must hold at `by`. Every round halves all of
 *  the open stretches with one shared set of reads. */
export async function firstBlocks(questions: Question[]): Promise<number[]> {
  const open = questions.map((question) => ({ ...question }));
  for (;;) {
    const left = open.filter(({ before, by }) => by - before > 1).map((question) => ({ question, block: (question.before + question.by) >> 1, key: question.key }));
    if (!left.length) return open.map(({ by }) => by);
    (await stateAt(left)).forEach((raw, index) => { const { question, block } = left[index]!; question[question.holds(raw) ? 'by' : 'before'] = block; });
  }
}
