import type Database from 'better-sqlite3';

import { getFact, putFact } from '../store.js';
import type { Waiting } from '../types.js';
import { nameTransfers, readBridge, type BridgeReading } from './bridge.js';
import { readCosts } from './costs.js';
import { readDays } from './days.js';
import { readSpends, readVotes, type VotesReading } from './governance.js';
import { readMailbox } from './mailbox.js';
import { readMarket, type MarketReading } from './market.js';
import { readPools } from './pools.js';
import { readPrograms } from './programs.js';
import { readRelease } from './release.js';
import { readHead, type Head } from './rpc.js';
import { readPayouts, readValidators } from './staking.js';
import { readSurfaces } from './surfaces.js';
import { readTokens, type TokensReading } from './tokens.js';
import { readVaraEth } from './vara-eth.js';
import { readVoters, type VotersReading } from './voters.js';
import { readVouchers } from './vouchers.js';
import type { VaraEthReading } from '../types.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const FINAL = 15_000; // a block is final well within this time of being made
type Read = (last: never, db: Database.Database) => Promise<{ value: unknown; block: number | null }>;

const chain = <Reading>(read: (head: Head, last: Reading | null, db: Database.Database) => Promise<unknown>) => async (last: Reading | null, db: Database.Database) => {
  const head = await readHead();
  return { block: head.block, value: await read(head, last, db) };
};

/** Each reading and how often it is made. What staking holds changes twice a day, so those two only look whether a new era began. */
const READERS: Record<string, [every: number, read: Read]> = {
  bridge: [5 * MINUTE, chain<BridgeReading>(readBridge)],
  vouchers: [HOUR, chain(readVouchers)],
  mailbox: [MINUTE, chain(readMailbox)],
  spends: [10 * MINUTE, chain(readSpends)],
  votes: [10 * MINUTE, chain<VotesReading>(readVotes)],
  voters: [10 * MINUTE, chain<VotersReading>(readVoters)],
  validators: [HOUR, chain(readValidators)],
  payouts: [HOUR, chain(readPayouts)],
  costs: [HOUR, chain(readCosts)],
  pools: [HOUR, chain(readPools)],
  programs: [HOUR, chain((head, _last, db) => readPrograms(head, db))],
  release: [HOUR, chain(readRelease)],
  surfaces: [15 * MINUTE, async (last, db) => ({ block: null, value: await readSurfaces(last, db) })],
  days: [HOUR, async () => ({ block: null, value: await readDays() })],
  market: [15 * MINUTE, async (last: MarketReading | null) => ({ block: null, value: await readMarket(last) })],
  tokens: [HOUR, chain<TokensReading>(readTokens)],
  vara_eth: [10 * MINUTE, async (last: VaraEthReading | null) => ({ block: null, value: await readVaraEth(last) })],
};

/** Makes every reading now, then on its own clock, and as soon as something in it closes. One that fails keeps its last good value and is tried again within ten minutes. */
export function startStateReaders(db: Database.Database, { log }: { log: (line: string) => void }): () => void {
  const timers = new Map<string, NodeJS.Timeout>();
  let stopped = false;
  async function run(key: string, every: number, read: Read): Promise<void> {
    let wait: number;
    try {
      const reading = await read(getFact(db, key)?.value as never ?? null as never, db);
      if (stopped) return;
      db.transaction(() => { putFact(db, key, reading); if (key === 'bridge') nameTransfers(db, reading.value as BridgeReading); })();
      const { waiting = [] } = reading.value as { waiting?: Waiting[] };
      wait = Math.min(every, Math.max(0, Math.min(...waiting.map(({ until_ts }) => until_ts ?? Infinity)) - Date.now()) + FINAL);
    } catch (caught) {
      if (stopped) return;
      // The message can quote bytes a stranger wrote.
      const error = (caught as Error).message.replace(/0x[0-9a-f]{65,}/gi, '(bytes)').slice(0, 160);
      log(`${key} could not be read: ${error}`);
      try { putFact(db, key, { error }); } catch (failure) { log(`That could not be written down: ${(failure as Error).message}`); }
      wait = Math.min(every, 10 * MINUTE);
    }
    timers.set(key, setTimeout(() => void run(key, every, read), wait));
  }
  for (const [key, [every, read]] of Object.entries(READERS)) void run(key, every, read);
  return () => { stopped = true; for (const timer of timers.values()) clearTimeout(timer); };
}
