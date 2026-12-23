import { isUtf8 } from 'node:buffer';

import type Database from 'better-sqlite3';

import type { Hex, Token } from '../types.js';
import { TOKEN_MANAGERS } from './bridge.js';
import { ethereum, NoAnswer, uint, vara, type Head } from './rpc.js';

const NOBODY = '0x' + '00'.repeat(32), GAS = 250_000_000_000; // as much as one block has
const AT_ONCE = 20, DAY = 86_400_000, STUMBLES = 20, LONGEST = 2_000;
const BALANCE_OF = '0x70a08231';
/** The tokens the bridge makes on Vara, and what it holds on Ethereum for each. Named by the Gear Foundation in its wiki. */
const BRIDGED = new Map<Hex, Hex>([
  ['0x4255ff4a87a4c13dc39f74ace8c4948bbef2f75fb639d66639a1cfcc99e6243e', '0xdac17f958d2ee523a2206206994597c13d831ec7'], // USDT
  ['0xd1de816d7dce6439504552686ab333e5b7302b1549763656b30af1f8a5871b6a', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'], // USDC
  ['0xde45bdbb0345919a11561d43a5082e0b25061d4a2c6eb80009c1cfbccb80d0de', '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'], // WETH
  ['0x4984671804477d0689eabcd5418eb751207f20f251eaf7884a25b98645f342b1', '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'], // WBTC
]);

/** `codes` says of each code whether its programs answer as a token. */
export interface TokensReading { items: Omit<Token, 'messages' | 'senders'>[]; codes: Record<Hex, boolean>; asked_at: number }

const said = (word: string) => Buffer.from([word.length << 2, ...Buffer.from(word)]);
/** Anybody can write anything into a name. */
export function wordOf(raw: Buffer | null | undefined): string | null {
  if (!raw?.length) return null;
  const wide = raw[0]! & 3, from = wide ? 2 : 1, size = wide === 0 ? raw[0]! >> 2 : wide === 1 && raw.length > 1 ? raw.readUInt16LE(0) >> 2 : 0, word = raw.subarray(from, from + size);
  if (word.length < size || !isUtf8(word)) return null;
  return [...word.toString().replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()].slice(0, 40).join('') || null;
}
async function inTurns<T, R>(all: T[], work: (one: T) => Promise<R>): Promise<R[]> {
  const done: R[] = [];
  for (let at = 0; at < all.length; at += AT_ONCE) done.push(...await Promise.all(all.slice(at, at + AT_ONCE).map(work)));
  return done;
}

/** Every program that answers as a token: its name, how much of it there is, and for a token from the bridge what the bridge holds for it. A code is asked through one of its programs, all of them once a day. */
export async function readTokens(head: Head, last: TokensReading | null, db: Database.Database): Promise<TokensReading> {
  const held = new Map(await Promise.all([...BRIDGED].map(async ([id, token]) => {
    const amounts = await Promise.all(TOKEN_MANAGERS.map((manager) => ethereum.send<Hex>('eth_call', [{ to: token, data: BALANCE_OF + manager.slice(2).padStart(64, '0') }, 'finalized'])));
    return [id, { token, held: String(amounts.reduce((sum, raw) => sum + BigInt(raw), 0n)) }] as const;
  })));
  const programs = db.prepare("SELECT id, code_id FROM programs WHERE status = 'active' AND code_id IS NOT NULL").all() as { id: Hex; code_id: Hex }[];
  if (!programs.length) throw new Error('The programs have not been read yet');
  const at = await vara.send<Hex | null>('chain_getBlockHash', [head.block]);
  if (!at) throw new Error('The node has no block ' + head.block);

  let stumbles = 0;
  /** Null when the program does not know the question, undefined when the node could not run it. One program can make a node stumble; many mean that the node has trouble. */
  const ask = async (program: Hex, service: string, question: string): Promise<Buffer | null | undefined> => {
    const route = '0x' + Buffer.concat([said(service), said(question)]).toString('hex');
    try {
      const { payload, code } = await vara.send<{ payload: string; code: { Success?: unknown } }>('gear_calculateReplyForHandle', [NOBODY, program, route, GAS, 0, at]);
      return code.Success && payload.startsWith(route) && payload.length < LONGEST ? Buffer.from(payload.slice(route.length), 'hex') : null;
    } catch (error) {
      if (error instanceof NoAnswer || ++stumbles > STUMBLES) throw error;
      return undefined;
    }
  };
  const supplyOf = async (id: Hex) => { const raw = await ask(id, 'Vft', 'TotalSupply'); return raw && (raw.length === 16 || raw.length === 32 ? uint(`0x${raw.toString('hex')}`) : null); };
  const about = async (id: Hex, question: string) => await ask(id, 'Vft', question) ?? await ask(id, 'VftMetadata', question);

  const whole = !last || Date.now() - last.asked_at > DAY, before = new Map(last?.items.map((token) => [token.id, token]));
  const through = new Map(programs.map(({ id, code_id }) => [code_id, id])), codes: Record<Hex, boolean> = {};
  for (const code of through.keys()) if (!whole && code in last!.codes) codes[code] = last!.codes[code]!;
  await inTurns([...through].filter(([code]) => !(code in codes)), async ([code, id]) => {
    const supply = await supplyOf(id);
    if (supply !== undefined) codes[code] = supply !== null; // asked again within the hour otherwise
    else if (last && code in last.codes) codes[code] = last.codes[code]!;
  });
  const items = await inTurns(programs.filter(({ code_id }) => codes[code_id]), async ({ id }) => {
    const supply = await supplyOf(id), had = before.get(id);
    if (supply === undefined) return had ?? null;
    if (supply === null) return null;
    const [name, symbol, decimals] = had && !whole ? [had.name, had.symbol, had.decimals] : await Promise.all([about(id, 'Name').then(wordOf), about(id, 'Symbol').then(wordOf), about(id, 'Decimals').then((raw) => (raw?.length === 1 ? raw[0]! : null))]);
    return { id, name, symbol, decimals, supply: String(supply), bridged: held.get(id) ?? null };
  });
  return { items: items.filter((token) => token !== null), codes, asked_at: whole ? Date.now() : last.asked_at };
}
