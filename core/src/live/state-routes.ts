import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';

import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';
import { calendar, rss, waitingText, type Entry } from './feeds.js';
import { accountIn, idOf, messages, MOST, OF_ADDRESS, refuse, snapshot, whole } from './messages-routes.js';
import { KNOWN, labelsIn } from './names.js';
import type { BridgeReading } from './state/bridge.js';
import type { Counted } from './state/days.js';
import type { VotesReading } from './state/governance.js';
import { grouped, holdingOf, type Holding, shortId, ss58, varaText } from './state/rpc.js';
import type { MarketReading } from './state/market.js';
import { accountOfPool, type PoolsReading } from './state/pools.js';
import type { PayoutsReading, ValidatorsReading } from './state/staking.js';
import type { TokensReading } from './state/tokens.js';
import { lone, type Count, type VotersReading } from './state/voters.js';
import { factOf, kept, madeAt, timeAt, type Fact, type Range } from './store.js';
import type { Activity, AddressView, BridgeOne, BridgePage, BridgeSums, BridgeTransfer, Costs, Days, Hex, LiveProgram, Market, Outcome, Page, Pool, Pools, Release, Share, Surface, Surfaces, Tokens, Validators, VaraEth, VaraEthReading, Voters, VotesPage, Waiting, WaitingKind, WaitingList } from './types.js';

/** The reading that holds the rows of each kind. */
const READINGS: Record<WaitingKind, string> = { bridge: 'bridge', voucher: 'vouchers', mailbox: 'mailbox', referendum: 'votes', validator: 'validators', payout: 'payouts', spend: 'spends' };
const KINDS = Object.keys(READINGS) as WaitingKind[];
const FEEDS = new Map([['waiting', 'Waiting on Vara'], ['messages', 'Messages on Vara'], ['activity', 'Activity on Vara']]);
const OUTCOMES: Record<Outcome, string> = { answered: 'answered', done: 'ran, no reply', failed: 'failed', not_run: 'did not run', waiting: 'waiting', queued: 'queued', sent: 'sent' };

const RSS = 'application/rss+xml; charset=utf-8';
const HOUR = 3_600_000;
const ERA = 12 * HOUR; // how often Vara chooses its validators, and so the step in which staked VARA comes free
const FEED_AGE = 6 * HOUR; // a feed or a calendar is read away from the site, where nobody sees that it is old
const OFFER_AGE = HOUR - 3_000; // an answer is kept by others for three seconds

const missing = (detail: string) => new ApiProblem(404, 'not-found', detail);
const unread = () => new ApiProblem(503, 'source-unavailable', 'This has not been read yet.');

function reading<T>(db: Database.Database, key: string): Fact<T> & { value: T } {
  const fact = factOf<T>(db, key);
  if (!fact?.value) throw unread();
  return fact as Fact<T> & { value: T };
}

const soonest = (a: Waiting, b: Waiting) => (a.until_block ?? Infinity) - (b.until_block ?? Infinity) || (a.since_block ?? Infinity) - (b.since_block ?? Infinity);

/** The validators this account has VARA behind, or null when that was not read yet. */
function backedBy(db: Database.Database, who: Hex): Validators['items'] | null {
  const staking = factOf<ValidatorsReading>(db, 'validators')?.value;
  return staking ? (staking.backers[who] ?? []).map((place) => staking.items[place]!) : null;
}

/** How many validators a pool stands behind, and how many of those earn nothing. */
function standing(db: Database.Database, id: number): Pick<Pool, 'validators' | 'silent'> {
  const behind = backedBy(db, accountOfPool(id));
  return { validators: behind?.length ?? null, silent: behind?.filter(({ silent_eras }) => silent_eras).length ?? null };
}
/** The staking pool whose VARA an account holds. */
function poolHeldBy(db: Database.Database, account: Hex): Pool | null {
  const pool = factOf<PoolsReading>(db, 'pools')?.value?.items.find((one) => one.account === account);
  return pool ? { ...pool, ...standing(db, pool.id) } : null;
}
function shareIn(db: Database.Database, { id, staked, rewards, leaving }: NonNullable<Holding['pool']>): Share {
  const pool = factOf<PoolsReading>(db, 'pools')?.value?.items.find((one) => one.id === id), staking = factOf<ValidatorsReading>(db, 'validators')?.value;
  return { pool: id, name: pool?.name ?? null, state: pool?.state ?? null, staked, rewards, leaving: leaving.map(({ era, amount }) => ({ amount, ts: staking ? staking.era_ts + (era - staking.era) * ERA : null })), ...standing(db, id) };
}

/** What is open, soonest to close first. With `who`: what that account waits for, is the other party of, or loses by because it backs a silent validator. */
function waitingFor(db: Database.Database, kinds: WaitingKind[], who?: Hex): WaitingList {
  const backed = new Set(who && backedBy(db, who)?.map(({ id }) => id));
  const facts = kinds.map((kind) => ({ kind, fact: factOf<{ waiting: Waiting[] }>(db, READINGS[kind]) })), read = facts.flatMap(({ fact }) => fact?.value ? [fact as Fact<{ waiting: Waiting[] }> & { value: { waiting: Waiting[] }; block: number }] : []);
  return {
    items: read.flatMap(({ value }) => value.waiting).filter((row) => !who || row.who === who || row.other === who || (row.kind === 'validator' && backed.has(row.who!))).sort(soonest),
    read_at: Math.min(...read.map((fact) => fact.read_at)), block: Math.min(...read.map((fact) => fact.block)), unread: facts.filter(({ fact }) => !fact?.value).map(({ kind }) => kind),
    failed: facts.filter(({ fact }) => fact?.value && !fact.ok).map(({ kind }) => kind),
  };
}

function notOld(read_at: number): void {
  if (Date.now() - read_at > FEED_AGE) throw new ApiProblem(503, 'source-unavailable', 'This could not be read from the chain in the last six hours.');
}

/** The same for a file that is read away from the site, written once for each reading. Half a list, or an old one, would read as the rest being closed. */
function waitingFile(db: Database.Database, name: string, who: Hex | undefined, write: (list: WaitingList) => string): string {
  const keys = Object.values(READINGS), facts = keys.map((key) => factOf(db, key));
  if (facts.some((fact) => !fact?.value)) throw unread();
  notOld(Math.min(...facts.map((fact) => fact!.read_at)));
  return kept(db, `${name} ${who}`, () => write(waitingFor(db, KINDS, who)), madeAt(db, keys));
}

/** A transfer as it can be shown: a delivery is not handed out when it was tested too long ago or the last reading failed. */
const shown = (transfer: BridgeTransfer, { ok }: Fact<unknown>): BridgeTransfer => !transfer.delivery || (ok && Date.now() - transfer.delivery.simulated_at < OFFER_AGE) ? transfer : { ...transfer, delivery: null };

const PLACES = ['delivered', 'ready', 'needs_root', 'unknown'] as const satisfies readonly BridgeTransfer['state'][];
function bridgeSums(transfers: BridgeTransfer[]): BridgeSums {
  type Sum = BridgeSums['months'][number]['tokens'][number];
  const states = { delivered: 0, ready: 0, needs_root: 0, unknown: 0 }, months = new Map<string, Map<Sum['token_contract'], Sum>>();
  for (const { ts, state, token, token_contract, amount, decimals } of [...transfers].reverse()) {
    const month = new Date(ts).toISOString().slice(0, 7), tokens = months.get(month) ?? new Map<Sum['token_contract'], Sum>(), one = tokens.get(token_contract) ?? { token, token_contract, decimals, count: 0, amount: '0' };
    states[state] += 1;
    tokens.set(token_contract, { ...one, count: one.count + 1, amount: String(BigInt(one.amount) + BigInt(amount ?? 0)) });
    months.set(month, tokens);
  }
  return { states, months: [...months].map(([month, tokens]) => ({ month, tokens: [...tokens.values()] })) };
}

/** Every program or one, the last to get a message first, then the newest. The + keeps SQLite to one pass over the index that holds these columns: 10 ms, where looking up each row takes 300. */
function programsIn(db: Database.Database, id?: Hex): LiveProgram[] {
  const only = (where: string) => id ? where : '';
  const names = new Map((db.prepare(`SELECT id, idl, label FROM codes WHERE idl IS NOT NULL ${only('AND id = (SELECT code_id FROM programs WHERE id = @id)')}`).all({ id }) as { id: Hex; idl: string; label: string | null }[]).map((code): [Hex, Pick<LiveProgram, 'label' | 'label_source'>] => {
    const services = [...new Set([...code.idl.matchAll(/^service (\w{1,80})/gm)].map(([, name]) => name!))].slice(0, 4).join(', ');
    return [code.id, code.label ? { label: code.label, label_source: 'interface' } : services ? { label: services, label_source: 'services' } : { label: null, label_source: null }];
  }));
  const rows = db.prepare(`SELECT p.id, p.code_id, p.status, p.inheritor, p.created_block, coalesce(m.messages, 0) AS messages, coalesce(m.senders, 0) AS senders, m.last_block, coalesce(m.methods, '[]') AS methods
    FROM programs p LEFT JOIN (SELECT recipient, count(*) AS messages, count(DISTINCT sender) AS senders, max(block) AS last_block, json_group_array(DISTINCT method) FILTER (WHERE method IS NOT NULL) AS methods
      FROM messages WHERE entry IN ('init', 'handle', 'reply') ${only('AND recipient = @id')} GROUP BY +recipient) m ON m.recipient = p.id ${only('WHERE p.id = @id')}
    ORDER BY m.last_block DESC NULLS LAST, p.created_block DESC NULLS LAST, p.id`).all({ id }) as (Omit<LiveProgram, 'label' | 'label_source' | 'methods' | 'has_interface'> & { methods: string })[];
  return rows.map(({ messages, senders, last_block, methods, ...program }) => {
    const named = names.get(program.code_id!) ?? { label: null, label_source: null }, known = KNOWN.get(program.id);
    return {
      ...program, ...known && named.label_source !== 'interface' ? { label: known.label, label_source: 'known' as const, what: known.what } : named,
      messages, senders, last_block, methods: (JSON.parse(methods) as string[]).sort(), has_interface: names.has(program.code_id!),
    };
  });
}
const programsOf = (db: Database.Database) => kept(db, 'programs', () => programsIn(db));

async function addressOf(db: Database.Database, id: Hex): Promise<AddressView> {
  const holding = await holdingOf(id); // first: a reading taken before a wait could be withdrawn by the end of it
  const counts = db.prepare(`SELECT count(*) FILTER (WHERE sender = @address) AS sent, count(*) FILTER (WHERE recipient = @address) AS received, min(block) AS first_block, max(block) AS last_block
    FROM ${OF_ADDRESS} WHERE entry <> 'event'`).get({ address: id }) as Pick<AddressView, 'sent' | 'received' | 'first_block' | 'last_block'>;
  const program = programsIn(db, id)[0] ?? null, waiting = waitingFor(db, KINDS, id), bridge = factOf<BridgeReading>(db, 'bridge');
  return {
    id, ss58: ss58(id), kind: program ? 'program' : factOf(db, 'programs')?.value ? 'wallet' : null, known: KNOWN.get(id) ?? null, program, ...counts,
    balance: holding?.balance ?? null, free: holding?.free ?? null, share: holding?.pool ? shareIn(db, holding.pool) : null, share_read: holding?.pool !== undefined, pool: poolHeldBy(db, id), waiting: waiting.items, unread: waiting.unread, failed: waiting.failed,
    bridge: (bridge?.value?.items ?? []).filter(({ transfer }) => transfer.from === id).map(({ transfer }) => shown(transfer, bridge!)),
    backing: backedBy(db, id)?.map(({ id: validator, name, silent_eras }) => ({ id: validator, name, silent_eras })) ?? null,
  };
}

/** The newest messages or activity for a feed reader. */
function entriesOf(db: Database.Database, kind: string, who: Hex | undefined): Entry[] {
  const labelOf = labelsIn(db), nameOf = (id: Hex) => labelOf(id) ?? shortId(id);
  if (kind === 'messages') {
    return messages(db, who ? { address: who } : {}).items.map((message) => ({
      id: message.id, href: '/message/' + message.id, at: message.ts, title: `${message.method ?? 'A message'} from ${nameOf(message.from)} to ${nameOf(message.to)}: ${OUTCOMES[message.outcome]}`,
      text: [`Block ${grouped(message.block)}`, BigInt(message.value ?? 0) ? `It carried ${varaText(BigInt(message.value!))}` : null, message.reason].filter(Boolean).join('. '),
    }));
  }
  return (db.prepare(`SELECT block, idx, ts, title, href FROM activity ${who ? 'WHERE who = @who OR other = @who' : ''} ORDER BY block DESC, idx DESC LIMIT 50`).all(who ? { who } : {}) as (Activity & { idx: number })[]).map(({ block, idx, ts, title, href }) => ({
    id: `activity:${block}-${idx}`, title, text: `Block ${grouped(block)}`, href: href ?? '/board', at: ts,
  }));
}

export function registerStateRoutes(server: FastifyInstance, db: Database.Database, publicBaseUrl: string): void {
  server.get('/v1/live/programs', (request, reply) => {
    const query = stringQuery(request, new Set(['q', 'active', 'limit', 'before'])), text = query.q?.toLowerCase(), account = query.q && accountIn(query.q);
    if (query.active !== undefined && query.active !== '1') throw refuse('active can only be 1.');
    const limit = whole(query, 'limit', 1, 200) ?? 50, start = whole(query, 'before', 0) ?? 0;
    if (!factOf(db, 'programs')?.value) throw unread();
    const programs = programsOf(db).filter(({ id, messages, label }) => (!query.active || messages) && (!text || (account ? id === account : id.includes(text) || [label, KNOWN.get(id)?.label].some((name) => name?.toLowerCase().includes(text)))));
    return snapshot(reply, { items: programs.slice(start, start + limit), next: start + limit < programs.length ? start + limit : null, total: programs.length } satisfies Page<LiveProgram>);
  });

  server.get('/v1/live/address/:id', async (request, reply) => {
    stringQuery(request, new Set());
    return snapshot(reply, await addressOf(db, idOf((request.params as { id: string }).id, 'An address')));
  });

  server.get('/v1/live/waiting', (request, reply) => {
    const query = stringQuery(request, new Set(['kind', 'who'])), kind = query.kind as WaitingKind | undefined;
    if (kind && !KINDS.includes(kind)) throw refuse(`kind must be one of ${KINDS.join(', ')}.`);
    const kinds = kind ? [kind] : KINDS, list = waitingFor(db, kinds, query.who ? idOf(query.who, 'who') : undefined);
    if (list.unread.length === kinds.length) throw unread();
    return snapshot(reply, list);
  });

  server.get('/v1/live/votes', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { votes, total }, block, read_at, ok } = reading<VotesReading>(db, 'votes');
    return snapshot(reply, { items: votes, total, block: block!, read_at, ok } satisfies VotesPage);
  });

  server.get('/v1/live/votes/:index/voters', (request, reply) => {
    stringQuery(request, new Set());
    const index = whole(request.params as { index: string }, 'index')!, { votes, total } = reading<VotesReading>(db, 'votes').value;
    if (index >= total) throw missing('There is no vote with this number.');
    const vote = votes.find((one) => one.index === index);
    if (!vote) throw unread();
    const now = reading<VotersReading>(db, 'voters'), { value: count, read_at, ok } = vote.state === 'open' ? { ...now, value: now.value.open[index] } : reading<Count>(db, 'voters:' + index);
    if (!count) throw unread();
    const { of, traced } = now.value;
    return snapshot(reply, { ...count, items: count.items.map((voter) => ({ ...voter, of: of[voter.id] ?? null })), settled: !count.items.some((voter) => lone(count, voter, of) && !traced.includes(voter.id)), read_at, ok } satisfies Voters);
  });

  server.get('/v1/live/bridge', (request, reply) => {
    const query = stringQuery(request, new Set(['limit', 'before', 'state'])), limit = whole(query, 'limit', 1, 200) ?? 50, before = whole(query, 'before', 0) ?? Infinity, state = query.state as BridgeTransfer['state'] | undefined;
    if (state && !PLACES.includes(state)) throw refuse(`state must be one of ${PLACES.join(', ')}.`);
    const fact = reading<BridgeReading>(db, 'bridge'), { value: { items, eth_root_block, paused, paused_on_ethereum }, read_at, ok } = fact, every = items.map(({ transfer }) => transfer);
    const asked = state ? every.filter((transfer) => transfer.state === state) : every, rest = asked.filter(({ nonce }) => nonce < before);
    return snapshot(reply, {
      items: rest.slice(0, limit).map((transfer) => shown(transfer, fact)), next: rest.length > limit ? rest[limit - 1]!.nonce : null, total: asked.length, eth_root_block, paused, paused_on_ethereum, block: fact.block!, read_at, ok, sums: bridgeSums(every),
    } satisfies BridgePage);
  });

  server.get('/v1/live/bridge/:nonce', (request, reply) => {
    stringQuery(request, new Set());
    const nonce = whole(request.params as { nonce: string }, 'nonce'), fact = reading<BridgeReading>(db, 'bridge'), found = fact.value.items.find(({ transfer }) => transfer.nonce === nonce);
    if (!found) throw missing('Vara has not queued a bridge message with this number.');
    return snapshot(reply, { ...shown(found.transfer, fact), reading: { block: fact.block!, read_at: fact.read_at, ok: fact.ok } } satisfies BridgeOne);
  });

  server.get('/v1/live/validators', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { era, era_ts, eras, items }, block, read_at, ok } = reading<ValidatorsReading>(db, 'validators'), checked = factOf<PayoutsReading>(db, 'payouts')?.value;
    return snapshot(reply, { era, era_ts, eras, block: block!, read_at, ok, items, payouts: checked ? { from_era: checked.from_era, to_era: checked.to_era } : null } satisfies Validators);
  });

  server.get('/v1/live/pools', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { items }, block, read_at, ok } = reading<PoolsReading>(db, 'pools'), behind = factOf<ValidatorsReading>(db, 'validators');
    return snapshot(reply, { items: items.map((pool) => ({ ...pool, ...standing(db, pool.id) })), block: block!, read_at, ok: ok && behind?.ok === true } satisfies Pools);
  });

  server.get('/v1/live/costs', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { items }, read_at, ok } = reading<Pick<Costs, 'items'>>(db, 'costs');
    return snapshot(reply, { items, read_at, ok } satisfies Costs);
  });

  server.get('/v1/live/surfaces', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { items }, read_at, ok } = reading<{ items: Surface[] }>(db, 'surfaces');
    return snapshot(reply, { items, read_at, ok } satisfies Surfaces);
  });

  /** The wallets behind the messages of each day, and the blocks they are counted in: a past day that is not wholly inside them is not known. */
  const writers = db.prepare("SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch'), count(DISTINCT sender) FROM messages WHERE block >= ? AND parent IS NULL AND entry <> 'event' GROUP BY 1").raw();
  const lastRange = db.prepare('SELECT * FROM ranges ORDER BY to_block DESC LIMIT 1');
  server.get('/v1/live/days', (request, reply) => {
    stringQuery(request, new Set());
    const { value, read_at, ok } = reading<{ items: Counted[] }>(db, 'days');
    const items = kept(db, 'days', () => {
      const held = lastRange.get() as Range | undefined, since = held && timeAt(db, held.from_block), until = held && timeAt(db, held.to_block);
      if (!held || !since || !until) return value.items.map((day) => ({ ...day, to_programs: null }));
      const wrote = new Map(writers.all(Math.max(held.from_block, held.to_block - value.items.length * 28_800)) as [string, number][]);
      return value.items.map((day) => { const start = Date.parse(day.date); return { ...day, to_programs: start >= since && (day.whole ? start + 86_400_000 : start) <= until ? wrote.get(day.date) ?? 0 : null }; });
    }, madeAt(db, ['days']));
    return snapshot(reply, { source: 'https://explorer.vara.network/vara/charts', read_at, ok, items } satisfies Days);
  });

  server.get('/v1/live/release', (request, reply) => {
    stringQuery(request, new Set());
    const { value, block, read_at, ok } = reading<Omit<Release, 'read_at' | 'ok' | 'block'>>(db, 'release');
    return snapshot(reply, { block: block!, read_at, ok, ...value } satisfies Release);
  });

  server.get('/v1/live/market', (request, reply) => {
    stringQuery(request, new Set());
    const { value, read_at, ok } = reading<MarketReading>(db, 'market');
    return snapshot(reply, { source: 'https://www.coingecko.com/en/coins/vara-network', read_at, ok, ...value } satisfies Market);
  });

  server.get('/v1/live/tokens', (request, reply) => {
    stringQuery(request, new Set());
    const { value: { items }, block, read_at, ok } = reading<TokensReading>(db, 'tokens'), used = new Map(programsOf(db).map((program) => [program.id, program]));
    return snapshot(reply, { block: block!, read_at, ok, items: items.map((token) => ({ ...token, messages: used.get(token.id)?.messages ?? 0, senders: used.get(token.id)?.senders ?? 0 })) } satisfies Tokens);
  });

  server.get('/v1/live/vara-eth', (request, reply) => {
    stringQuery(request, new Set());
    const { value, read_at, ok } = reading<VaraEthReading>(db, 'vara_eth');
    return snapshot(reply, { read_at, ok, ...value } satisfies VaraEth);
  });

  server.get('/v1/live/interfaces/:id', (request, reply) => {
    stringQuery(request, new Set());
    const id = (request.params as { id: string }).id.toLowerCase();
    if (!/^0x[0-9a-f]{16}$/.test(id)) throw refuse('An interface id must be 0x and 16 hex digits.');
    const services = (db.prepare('SELECT service, functions, code_id FROM interfaces WHERE id = ? ORDER BY code_id LIMIT ?').all(id, MOST) as { service: string; functions: string; code_id: Hex }[]).map((row) => ({ ...row, functions: JSON.parse(row.functions) as string[] }));
    if (!services.length) throw missing('No code on Vara publishes an interface with this id.');
    const service_count = services.length < MOST ? services.length : db.prepare('SELECT count(*) FROM interfaces WHERE id = ?').pluck().get(id) as number;
    return snapshot(reply, { id, services, service_count });
  });

  server.get('/v1/live/codes/:id/idl', (request, reply) => {
    stringQuery(request, new Set());
    const id = (request.params as { id: string }).id.toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(id)) throw refuse('A code id must be 0x and 64 hex digits.');
    const idl = db.prepare('SELECT idl FROM codes WHERE id = ?').pluck().get(id) as string | null | undefined;
    if (!idl) throw missing('This code publishes no interface.');
    return snapshot(reply.type('text/plain; charset=utf-8'), idl);
  });

  server.get('/v1/live/feed.xml', (request, reply) => {
    const query = stringQuery(request, new Set(['address', 'kind'])), kind = query.kind ?? 'waiting', who = query.address ? idOf(query.address, 'address') : undefined;
    const title = FEEDS.get(kind);
    if (!title) throw refuse(`kind must be one of ${[...FEEDS.keys()].join(', ')}.`);
    const href = who ? '/address/' + who : kind === 'waiting' ? '/waiting' : '/board';
    const write = (entries: Entry[], read_at: number) => rss(publicBaseUrl, who ? `${title}, ${ss58(who)}` : title, href, entries, read_at);
    if (kind === 'waiting') {
      return snapshot(reply.type(RSS), waitingFile(db, 'feed', who, ({ items, read_at }) => write(items.map((row) => ({ id: `${row.key} ${row.state}`, title: row.title, text: waitingText(row), href: row.href, at: row.since_ts })), read_at)));
    }
    const head = db.prepare('SELECT max(to_block) FROM ranges').pluck().get() as number | null, head_ts = head === null ? null : timeAt(db, head);
    if (head_ts === null) throw unread();
    notOld(head_ts);
    return snapshot(reply.type(RSS), kept(db, `feed ${kind} ${who}`, () => write(entriesOf(db, kind, who), head_ts)));
  });

  server.get('/v1/live/calendar.ics', (request, reply) => {
    const query = stringQuery(request, new Set(['who']));
    return snapshot(reply.type('text/calendar; charset=utf-8'), waitingFile(db, 'calendar', query.who ? idOf(query.who, 'who') : undefined, ({ items, read_at }) => calendar(publicBaseUrl, items, read_at)));
  });
}
