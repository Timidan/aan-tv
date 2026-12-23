import { setTimeout as sleep } from 'node:timers/promises';

import type { Day } from '../types.js';

const CHARTS = 'https://explorer.vara.network/api/v1/networks/vara/charts?days=90';
const TRIES = 5, FEWEST = 60;
export type Counted = Omit<Day, 'to_programs'>;

/** A count it sent, or null for one it says it does not have. */
function count(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number)) throw new Error('Vara Explorer sent a count that is not a number');
  return number;
}

/** An amount of VARA it sent, too large to be kept as a number. */
function amount(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (!/^\d+$/.test(String(value))) throw new Error('Vara Explorer sent an amount that is not a number');
  return String(value);
}

/** What all accounts did each day, as Vara Explorer counts it: this index only reads what concerns programs, votes, staking and the bridge.
 *  Everybody who looks at the explorer shares one limit, so it often refuses for some seconds. */
export async function readDays(wait = 12_000): Promise<{ items: Counted[] }> {
  for (let left = TRIES; ; left--) {
    const response = await fetch(CHARTS, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } }).catch(() => { throw new Error('Vara Explorer cannot be reached'); });
    if (response.status === 429 && left > 1) { await sleep(wait); continue; }
    if (!response.ok) throw new Error(`Vara Explorer answers with error ${response.status}`);
    const days = (await response.json() as { data?: { days?: unknown } }).data?.days;
    if (!Array.isArray(days) || days.length < FEWEST) throw new Error('Vara Explorer sent too few days');
    return { items: (days as Record<string, unknown>[]).map((day, index) => {
      // one after the other, so that none is missing, twice or out of order
      if (Date.parse(String(day.date)) !== Date.parse(String(days[0].date)) + index * 86_400_000 || !/^\d{4}-\d\d-\d\d$/.test(String(day.date))) throw new Error('Vara Explorer sent days that do not follow each other');
      return { date: String(day.date), whole: day.coverage === 'complete', accounts: count(day.activeAccounts), new_accounts: count(day.newAccounts), transactions: count(day.signedExtrinsics), fees: amount(day.transactionFees), moved: amount(day.transferVolume) };
    }) };
  }
}
