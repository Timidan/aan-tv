import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';

import { stringQuery } from '../api/routes/shared.js';
import { OF_ADDRESS, parties, rangeOf, snapshot } from './messages-routes.js';
import { KNOWN, labelsIn } from './names.js';
import { back, kept, timeAt, type Range } from './store.js';
import type { Deed, Deeds, Hex } from './types.js';

const MOST = 50, FACES = 64, HOUR = 3_600_000;

/** What a message did, said of its sender. `of` is the known name of the program it went to, or of another program that runs the same code; `method` is what it asked for. The first that fits counts. */
const RULES: { key: string; text: string; of: RegExp; method: RegExp }[] = [
  { key: 'ethereum_blocks', text: "brought Ethereum's blocks to Vara", of: /^Bridge light client/, method: /^Service(SyncUpdate|ReplayBack|Preparation)\./ },
  { key: 'to_ethereum', text: 'asked to move tokens to Ethereum', of: /^Bridge token manager$/, method: /^VftManager\.RequestBridging$/ },
  { key: 'delivery', text: 'paid for delivery to Ethereum', of: /^Bridging payment$/, method: /^BridgingPayment\.PayFees$/ },
  { key: 'from_ethereum', text: 'passed on proof of a payment made on Ethereum', of: /^Bridge historical proxy$/, method: /^HistoricalProxy\.Redirect$/ },
  { key: 'swap', text: 'swapped tokens', of: /^RivrDEX .+ pool$/, method: /^Pair\.Swap/ },
  { key: 'pool', text: 'put tokens into a swap pool or took them out', of: /^RivrDEX .+ pool$/, method: /^Pair\.(Add|Remove)Liquidity$/ },
  { key: 'send', text: 'sent tokens', of: /^(W[A-Z]+$|Wrapped VARA|GrowStreams VARA)/, method: /\.Transfer(From)?$/ },
  { key: 'allow', text: 'allowed a program to spend tokens', of: /^(W[A-Z]+$|Wrapped VARA|GrowStreams VARA)/, method: /\.Approve$/ },
  { key: 'wrap', text: 'turned VARA into a token that programs can use, or back', of: /^(Wrapped VARA|GrowStreams VARA)/, method: /^(VftNativeExchange\.(Mint|Burn|BurnAll)|SuperTokenService\.(Unwrap|Wrap)Native)$/ },
  { key: 'stream', text: 'started, stopped or cashed in a payment that runs by the second', of: /^GrowStreams streams/, method: /^StreamService\.(CreateStream|StopStream|Withdraw)$/ },
  { key: 'stream_fee', text: 'took a fee in a GrowStreams token', of: /^GrowStreams VARA/, method: /\.CollectFee$/ },
  { key: 'issue', text: 'issued or destroyed GrowStreams tokens', of: /^GrowStreams VARA/, method: /\.(Mint|Burn)$/ },
  { key: 'bounty', text: 'posted, claimed or paid out a reward for work', of: /^GrowStreams bounties$/, method: /^BountyService\.(CreateBounty|ClaimBounty|VerifyAndStartStream)$/ },
  { key: 'position', text: 'opened or closed a position on a stock price', of: /^GrowStreams perps desk$/, method: /\.(Open|Close)StockPosition$/ },
  { key: 'prices', text: 'reported prices', of: /^GrowStreams perps desk$/, method: /\.PushOraclePrices$/ },
  { key: 'order', text: 'placed or filled an order to buy or sell', of: /^GrowStreams spot order book$/, method: /\.(Place|Fill)SpotOrder$/ },
  { key: 'settings', text: "changed a program's settings", of: /./, method: /\.(Set|Register|Add|Remove)[A-Z]/ },
];
const START = ['start', 'started a program'], WROTE = ['wrote', 'wrote to a wallet'], REPLY = ['reply', 'replied to a program'];
const PUBLISHED = ['published', 'asked a program for something on its published list'], UNPUBLISHED = ['unpublished', 'sent a message whose meaning is not published on the chain'];

/** Says for any program and method which deed it is. A method counts as published when the code of the program lists it. */
function translator(db: Database.Database): (entry: string, to: Hex, method: string | null) => string[] {
  const codeOf = db.prepare('SELECT code_id FROM programs WHERE id = ?').pluck(), alike = new Map<unknown, string>();
  for (const [id, { label }] of KNOWN) { const code = codeOf.get(id); if (code) alike.set(code, label); }
  const listed = new Map<string, Set<string>>();
  for (const { code_id, service, functions } of db.prepare('SELECT code_id, service, functions FROM interfaces').all() as { code_id: string; service: string; functions: string }[]) {
    const own = listed.get(code_id) ?? new Set<string>();
    for (const name of JSON.parse(functions) as string[]) own.add(`${service}.${name}`);
    listed.set(code_id, own);
  }
  const said = new Map<string, string[]>();
  return (entry, to, method) => {
    if (entry === 'init') return START;
    if (entry === 'sent') return WROTE;
    if (entry === 'reply') return REPLY;
    if (method === null) return UNPUBLISHED;
    let deed = said.get(to + method);
    if (!deed) {
      const code = codeOf.get(to) as string | undefined, name = KNOWN.get(to)?.label ?? (code && alike.get(code)), rule = name && RULES.find((one) => one.of.test(name) && one.method.test(method));
      said.set(to + method, deed = rule ? [rule.key, rule.text] : code && listed.get(code)?.has(method) ? PUBLISHED : UNPUBLISHED);
    }
    return deed;
  };
}

// ponytail: every question reads its messages again, about 0.2 s for 30 days of 14,000 and 0.5 s for ten times that. Keep sums per hour in the file once it comes near.
/** What people and scripts did in one stretch, in words, counted and narrowed to one side as /stretch does it: every message but a program's own events. */
function deeds(db: Database.Database, query: Record<string, string>): Deeds {
  const { from, to, from_ts, to_ts } = rangeOf(db, query);
  const { where, values } = parties(query, true), held = `FROM ${query.address === undefined ? 'messages' : OF_ADDRESS} m WHERE ${['block BETWEEN @from AND @to', ...where].join(' AND ')}`;
  const labelOf = labelsIn(db), deedOf = translator(db), reasonOf = db.prepare('SELECT reason FROM messages WHERE id = ?').pluck();
  const found = new Map<string, Omit<Deed, 'senders' | 'from' | 'programs' | 'methods'> & { who: Map<Hex, number>; at: Set<Hex>; asked: Map<string, Deed['methods'][number]> }>(), reasons = new Map<string, Deeds['reasons'][number]>();
  // the time is read from the block: the index holds all the rest, and visiting each message for it took seven times as long
  const rows = db.prepare(`SELECT id, entry, outcome, sender, recipient, method, (SELECT b.ts FROM blocks b WHERE b.block = m.block), block ${held} ORDER BY block DESC, idx DESC`).raw().iterate({ ...values, from, to }) as IterableIterator<[id: Hex, entry: string, outcome: string, sender: Hex, recipient: Hex, method: string | null, ts: number, block: number]>;
  const failures: Hex[] = [], length = to_ts - from_ts, bin_ms = length <= 48 * HOUR ? HOUR : length <= 240 * HOUR ? 6 * HOUR : 24 * HOUR, first = Math.floor(from_ts / bin_ms);
  const bins = Array.from({ length: Math.floor(to_ts / bin_ms) - first + 1 }, (_, i): Deeds['bins'][number] & { count: number } => ({ ts: (first + i) * bin_ms, count: 0, failed: 0, by: {}, blocks: null }));
  let total = 0;
  for (const [id, entry, outcome, sender, recipient, method, ts, block] of rows) {
    const [key, text] = deedOf(entry, recipient, method) as [string, string], program = entry === 'sent' ? sender : recipient, ask = program + (method ?? '');
    let deed = found.get(key);
    if (!deed) found.set(key, deed = { key, text, count: 0, failed: 0, not_run: 0, open: 0, last_id: id, who: new Map(), at: new Set(), asked: new Map() });
    let asked = deed.asked.get(ask);
    if (!asked) deed.asked.set(ask, asked = { to: program, label: labelOf(program), method, count: 0 });
    total += 1; deed.count += 1; asked.count += 1; deed.who.set(sender, (deed.who.get(sender) ?? 0) + 1); deed.at.add(program);
    const bin = bins[Math.min(bins.length - 1, Math.max(0, Math.floor(ts / bin_ms) - first))]!;
    bin.count += 1; bin.by[key] = (bin.by[key] ?? 0) + 1; bin.blocks = [block, bin.blocks?.[1] ?? block]; // newest first
    if (outcome === 'failed' || outcome === 'not_run') { deed[outcome] += 1; bin.failed += 1; failures.push(id); }
    else if (outcome === 'waiting' || outcome === 'queued') deed.open += 1;
  }
  for (const id of failures) {
    const text = ((reasonOf.get(id) as string | null) ?? 'No reason was given').replace(/0x[0-9a-f]*(\.\.[0-9a-f]+)?/gi, '0x…'), known = reasons.get(text); // the same fault with another number in it is the same reason
    if (known) known.count += 1; else reasons.set(text, { text, count: 1, last_id: id });
  }
  // the same length of time before, by the clock: blocks are not always made at the same pace
  const edge = timeAt(db, from - 1), earlier = edge === null ? from : back(db, from - 1, to_ts - edge);
  const covered = db.prepare('SELECT 1 FROM ranges WHERE from_block <= ? AND to_block >= ?').pluck().get(earlier, from - 1);
  const read = db.prepare('SELECT max(from_block, @from) AS from_block, min(to_block, @to) AS to_block FROM ranges WHERE to_block >= @from AND from_block <= @to ORDER BY 1').all({ from, to }) as Range[], known = read.map((range) => [timeAt(db, range.from_block)!, timeAt(db, range.to_block)!] as const);
  return {
    from_block: from, to_block: to, from_ts, to_ts, total, read,
    bin_ms, bins: bins.map((bin) => (bin.count || known.some(([a, b]) => a < bin.ts + bin_ms && b >= bin.ts) ? bin : { ...bin, count: null })),
    rev: db.prepare('SELECT rev FROM counter').pluck().get() as number,
    before: covered ? { total: db.prepare(`SELECT count(*) ${held}`).pluck().get({ ...values, from: earlier, to: from - 1 }) as number } : null,
    deeds: [...found.values()].sort((a, b) => Number(a.key === 'unpublished') - Number(b.key === 'unpublished') || b.count - a.count).map(({ who, at, asked, ...deed }) => ({
      ...deed, senders: who.size, from: [...who].sort((a, b) => b[1] - a[1]).slice(0, FACES).map(([id, count]) => ({ id, count })), programs: at.size, methods: [...asked.values()].sort((a, b) => b.count - a.count).slice(0, MOST),
    })),
    reasons: [...reasons.values()].sort((a, b) => b.count - a.count).slice(0, MOST),
  };
}

export function registerDeeds(server: FastifyInstance, db: Database.Database): void {
  server.get('/v1/live/deeds', (request, reply) => {
    const query = stringQuery(request, new Set(['days', 'day', 'from', 'to', 'sender', 'recipient', 'address', 'not']));
    return snapshot(reply, kept(db, 'deeds ' + JSON.stringify(query), () => deeds(db, query)));
  });
}
