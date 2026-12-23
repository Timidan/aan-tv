import type { Hex, Release } from '../types.js';
import { timeOf, type Head, type Value } from './rpc.js';

/** `per` comes free with every block from `start` on, until nothing is left. */
export interface Schedule { who: Hex; locked: bigint; per: bigint; start: number }

const MONTHS = 120; // a schedule can be written to run for thousands of years
const left = ({ locked, per, start }: Schedule, block: number) => { const freed = BigInt(Math.max(0, block - start)) * per; return freed < locked ? locked - freed : 0n; };
const held = (schedules: Schedule[], block: number) => schedules.reduce((sum, one) => sum + left(one, block), 0n);

/** What is still locked, whose it is and until when, and how much comes free in each month to come (in UTC; the first is what is left of this one). */
export function release(schedules: Schedule[], head: Pick<Head, 'block' | 'ts' | 'block_ms'>): Omit<Release, 'read_at' | 'ok' | 'block'> {
  const open = schedules.filter((one) => left(one, head.block)), ends = ({ locked, per, start }: Schedule) => start + Number((locked + per - 1n) / per);
  const months: Release['months'] = [];
  for (let from = head.ts, now = held(open, head.block); now && months.length < MONTHS;) {
    const day = new Date(from), next = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1), then = held(open, head.block + Math.ceil((next - head.ts) / head.block_ms) - 1);
    months.push({ month: day.toISOString().slice(0, 7), amount: String(now - then) });
    [from, now] = [next, then];
  }
  const owners = new Map<Hex, Schedule[]>();
  for (const one of open) owners.set(one.who, [...owners.get(one.who) ?? [], one]);
  const items = [...owners].map(([id, own]) => ({ id, sum: held(own, head.block), until_block: Math.max(...own.map(ends)) }))
    .sort((a, b) => (a.sum === b.sum ? 0 : a.sum < b.sum ? 1 : -1)).map(({ id, sum, until_block }) => ({ id, locked: String(sum), until_block, until_ts: timeOf(head as Head, until_block) }));
  return { locked: String(held(open, head.block)), months, items };
}

/** The release schedules the chain keeps. The first of them were written when Vara began. */
export async function readRelease(head: Head): Promise<ReturnType<typeof release>> {
  const rows = await head.item('vesting.vesting').entries();
  return release(rows.flatMap(([{ args: [who] }, value]) => (value.unwrap() as unknown as Value[]).map((one) => (
    { who: who!.toHex(), locked: one.get('locked').toBigInt(), per: one.get('perBlock').toBigInt() || 1n, start: one.get('startingBlock').toNumber() }))), head);
}
