import type Database from 'better-sqlite3';

import { getFact } from '../store.js';
import type { Surface } from '../types.js';
import { grouped } from './rpc.js';

const WAIT = 20_000;
const ask = (method: string, params: unknown) => ({ jsonrpc: '2.0', id: 1, method, params });
const newest = (text: string) => 'Newest block ' + grouped(Number((JSON.parse(text) as { result: { number: string } }).result.number));
const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** One light question to each public service, and what its answer shows. `api` is where to ask when that is not the page itself. */
const CHECKS: { key: string; name: string; url: string; api?: string; body?: object; read: (text: string, db: Database.Database) => string }[] = [
  { key: 'rpc', name: 'Server for wallets and apps (RPC)', url: 'https://rpc.vara.network', body: ask('chain_getHeader', []), read: newest },
  { key: 'archive', name: 'Server with the whole history (archive)', url: 'https://archive-rpc.vara.network', body: ask('chain_getHeader', []), read: newest },
  {
    key: 'idea', name: 'Gear Idea, the list of programs', url: 'https://idea.gear-tech.io', api: 'https://explorer-idea.gear-tech.io/api',
    body: ask('program.all', { genesis: '0xfe1b4c55fd4d668101126434206571a7838a8b6b93a6d1b95d607e78e6c53763', limit: 1 }),
    read: (text, db) => {
      const [program] = (JSON.parse(text) as { result: { result: [{ blockNumber: string; timestamp: string }] } }).result.result;
      const later = db.prepare('SELECT count(*) FROM programs WHERE created_block > ?').pluck().get(Number(program.blockNumber)) as number;
      const compared = !getFact(db, 'programs')?.value ? '' : later ? `. ${later} newer ${later > 1 ? 'ones are' : 'one is'} on chain` : '. None newer is on chain';
      return `Newest program it lists is from ${day(program.timestamp)}${compared}`;
    },
  },
  {
    key: 'subsquare', name: 'Subsquare, the voting site', url: 'https://vara.subsquare.io', api: 'https://vara-api.subsquare.io/gov2/referendums?page=1&page_size=1',
    read: (text) => 'Newest vote it lists is ' + (JSON.parse(text) as { items: [{ referendumIndex: number }] }).items[0].referendumIndex,
  },
  { key: 'explorer', name: 'Vara Explorer', url: 'https://explorer.vara.network', read: () => 'The page loads' },
  { key: 'bridge', name: 'Bridge website', url: 'https://bridge.vara.network', read: () => 'The page loads' },
];

async function check({ url, api, body, read }: typeof CHECKS[number], db: Database.Database): Promise<Pick<Surface, 'ok' | 'detail'>> {
  try {
    const response = await fetch(api ?? url, { signal: AbortSignal.timeout(WAIT), ...body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } });
    if (!response.ok) return { ok: false, detail: `Answers with error ${response.status}` };
    const text = await response.text();
    try { return { ok: true, detail: read(text, db) }; } catch { return { ok: false, detail: 'Answers with something other than what was asked for' }; }
  } catch (error) {
    return { ok: false, detail: (error as Error).name === 'TimeoutError' ? `No answer in ${WAIT / 1_000} seconds` : 'Cannot be reached' };
  }
}

/** `since` is when a service last changed between answering and not. Until a change has been seen it is not known. */
export async function readSurfaces(last: { items: Surface[] } | null, db: Database.Database): Promise<{ items: Surface[] }> {
  return {
    items: await Promise.all(CHECKS.map(async (asked) => {
      const { key, name, url } = asked, before = last?.items.find((item) => item.key === key);
      let found = await check(asked, db);
      if (!found.ok) found = await check(asked, db); // one lost request is not an outage
      const checked_at = Date.now();
      return { key, name, url, ...found, checked_at, since: !before ? null : before.ok === found.ok ? before.since : checked_at };
    })),
  };
}
