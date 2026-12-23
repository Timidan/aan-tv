import { afterEach, expect, test, vi } from 'vitest';

import { readDays } from '../../src/live/state/days.js';
import { readMarket } from '../../src/live/state/market.js';
import { accountOfPool } from '../../src/live/state/pools.js';
import { release } from '../../src/live/state/release.js';
import { shareOf } from '../../src/live/state/rpc.js';
import { wordOf } from '../../src/live/state/tokens.js';

afterEach(() => { vi.unstubAllGlobals(); });

test('waits when Vara Explorer is busy, and never takes a missing count for zero', async () => {
  const days = Array.from({ length: 90 }, (_, k) => ({ date: new Date(Date.UTC(2026, 8, 24 + k)).toISOString().slice(0, 10), coverage: 'complete', activeAccounts: '97' as string | null, newAccounts: '0', signedExtrinsics: '529', transactionFees: '300000000000000', transferVolume: '45500000000000000000' }));
  Object.assign(days[89]!, { coverage: 'partial', activeAccounts: null });
  const answers = [new Response('{}', { status: 429 }), Response.json({ data: { days } }), Response.json({ data: { days: days.with(3, { ...days[3]!, activeAccounts: 'many' }) } }), Response.json({ data: { days: days.toSpliced(3, 1) } })];
  vi.stubGlobal('fetch', vi.fn(async () => answers.shift()));
  expect((await readDays(0)).items.slice(-2)).toEqual([
    { date: '2026-12-21', whole: true, accounts: 97, new_accounts: 0, transactions: 529, fees: '300000000000000', moved: '45500000000000000000' },
    { date: '2026-12-22', whole: false, accounts: null, new_accounts: 0, transactions: 529, fees: '300000000000000', moved: '45500000000000000000' },
  ]);
  await expect(readDays(0)).rejects.toThrow('not a number');
  await expect(readDays(0)).rejects.toThrow('do not follow each other');
});

test('says what is still locked, whose it is and in which month each part comes free', () => {
  const day = 28_800, head = { block: 1_000_000, ts: Date.UTC(2026, 11, 22), block_ms: 3_000 };
  const { locked, months, items } = release([
    { who: '0x01', locked: 100n, per: 1n, start: 100 }, // all of it came free long ago
    { who: '0x02', locked: BigInt(20 * day), per: 1n, start: head.block }, // 10 days of December, 10 of January
    { who: '0x03', locked: 50n, per: 50n, start: head.block + 45 * day }, // starts in February
    { who: '0x03', locked: 7n, per: 2n, start: head.block },
  ], head);
  expect(locked).toBe(String(20 * day + 57));
  expect(months).toEqual([{ month: '2026-12', amount: String(10 * day - 1 + 7) }, { month: '2027-01', amount: String(10 * day + 1) }, { month: '2027-02', amount: '50' }]);
  expect(items.map(({ id, until_block }) => [id, until_block - head.block])).toEqual([['0x02', 20 * day], ['0x03', 45 * day + 1]]);
});

test('takes the price at the start of each day, keeps older days and never the price of this moment', async () => {
  const day = (date: string) => Date.parse(date), usd = (value: number) => ({ usd: value });
  const coin = { market_data: { current_price: usd(3), market_cap: usd(9), total_volume: usd(30), ath: usd(5), ath_date: { usd: '2023-09-20' }, atl: usd(1), atl_date: { usd: '2026-12-22' } }, tickers: [7, 4].map((volume) => ({ market: { name: 'Gate' }, converted_volume: usd(volume), is_stale: false, is_anomaly: false })) };
  const answers = [coin, { prices: [[day('2026-12-21'), 1], [day('2026-12-22'), 2], [day('2026-12-22') + 5_000, 3]], total_volumes: [[day('2026-12-21'), 10], [day('2026-12-22'), 20], [day('2026-12-22') + 5_000, 30]] }];
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(answers.shift())));
  const { days, places, usd: now } = await readMarket({ days: [{ date: '2025-12-20', usd: 8, volume: null }] } as never, day('2026-12-22') + 6_000);
  expect([now, places, days]).toEqual([3, [{ name: 'Gate', volume: 11 }], [{ date: '2025-12-20', usd: 8, volume: null }, { date: '2026-12-21', usd: 1, volume: 10 }, { date: '2026-12-22', usd: 2, volume: 20 }]]);
});

test('reads the name a token gives itself, and nothing that hides in it', () => {
  const raw = (word: string, size = Buffer.byteLength(word)) => Buffer.concat([size < 64 ? Buffer.from([size << 2]) : Buffer.from([(size << 2 | 1) & 255, size >> 6]), Buffer.from(word)]);
  expect([raw('WUSDT'), raw('a\u202Eb\n'), raw('x'.repeat(39) + '🎁🎁'), raw('AB', 5), null].map(wordOf)).toEqual(['WUSDT', 'ab', 'x'.repeat(39) + '🎁', null, null]);
});

test('reads a share in a staking pool the way the chain stores it', () => {
  const little = (n: bigint, bytes: number) => Buffer.from(n.toString(16).padStart(2 * bytes, '0'), 'hex').reverse().toString('hex'), VARA = 10n ** 12n;
  const member = `0x${little(28n, 4)}${little(5n * VARA, 16)}${little(7n, 16)}04${little(301n, 4)}${little(200n * VARA, 16)}` as const;
  const raw = (n: bigint) => `0x${little(n, 16)}` as const;
  expect(shareOf(member, raw(3n), raw(204n * VARA))).toEqual({ id: 28, staked: String(4n * VARA), rewards: '3', leaving: [{ era: 301, amount: String(200n * VARA) }] }); // the pool lost some of it
  expect(() => shareOf(member, null, raw(1n))).toThrow('another shape');
  expect(() => shareOf(`0x${member.slice(2, -2)}`, raw(3n), raw(1n))).toThrow('another shape');
  expect(accountOfPool(22)).toBe('0x6d6f646c70792f6e6f706c730016000000000000000000000000000000000000');
});
