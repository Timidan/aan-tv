import type { Market } from '../types.js';

const COIN = 'https://api.coingecko.com/api/v3/coins/vara-network';
type Usd<T> = { usd: T };
interface Coin {
  market_data: { current_price: Usd<number>; market_cap: Usd<number>; total_volume: Usd<number>; ath: Usd<number>; ath_date: Usd<string>; atl: Usd<number>; atl_date: Usd<string> };
  tickers: { market: { name: string }; converted_volume: Usd<number>; is_stale: boolean; is_anomaly: boolean }[];
}
type Points = [ts: number, usd: number][];

async function ask<T>(path: string): Promise<T> {
  const response = await fetch(COIN + path, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } }).catch(() => { throw new Error('CoinGecko cannot be reached'); });
  if (!response.ok) throw new Error(`CoinGecko answers with error ${response.status}`);
  return await response.json() as T;
}
const number = (value: unknown): number => { if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('CoinGecko sent something other than a number'); return value; };
const DAY = 86_400_000, dateOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const when = (text: string): number => number(Date.parse(text));
/** The last point is of this moment, all others are of the start of a day. */
const starts = (points: Points) => new Map(points.filter(([ts]) => ts % DAY === 0).map(([ts, usd]) => [dateOf(ts), number(usd)]));

/** What one VARA costs on the exchanges, now and at the start of each day in UTC. The days are asked for once a day, and those already known are kept when CoinGecko no longer gives them. */
export async function readMarket(last: MarketReading | null, now = Date.now()): Promise<MarketReading> {
  const { market_data: data, tickers } = await ask<Coin>('?localization=false&tickers=true&market_data=true&community_data=false&developer_data=false&sparkline=false');
  let days = last?.days ?? [];
  if (days.at(-1)?.date !== dateOf(now)) {
    const { prices, total_volumes } = await ask<{ prices: Points; total_volumes: Points }>('/market_chart?vs_currency=usd&days=365'), fresh = starts(prices), traded = starts(total_volumes);
    if (fresh.size < 2) throw new Error('CoinGecko sent no days');
    days = [...new Map([...days.map((day) => [day.date, day] as const), ...[...fresh].map(([date, usd]) => [date, { date, usd, volume: traded.get(date) ?? null }] as const)]).values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const places = new Map<string, number>();
  for (const { market, converted_volume, is_stale, is_anomaly } of tickers) if (!is_stale && !is_anomaly) places.set(market.name, (places.get(market.name) ?? 0) + number(converted_volume.usd));
  return {
    usd: number(data.current_price.usd), value: number(data.market_cap.usd), volume: number(data.total_volume.usd),
    high: { usd: number(data.ath.usd), at: when(data.ath_date.usd) }, low: { usd: number(data.atl.usd), at: when(data.atl_date.usd) },
    places: [...places].map(([name, volume]) => ({ name, volume })).sort((a, b) => b.volume - a.volume), days,
  };
}
export type MarketReading = Omit<Market, 'read_at' | 'ok' | 'source'>;
