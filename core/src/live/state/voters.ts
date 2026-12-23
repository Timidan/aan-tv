import { setImmediate } from 'node:timers/promises';

import type { ApiPromise } from '@polkadot/api';
import type Database from 'better-sqlite3';

import { putFact } from '../store.js';
import type { Hex, Reading, Voter, Voters } from '../types.js';
import type { VotesReading } from './governance.js';
import { archive, connect, hashOf, type Head, type Value } from './rpc.js';

const A_PASS = 4; // ended votes read, and wallets traced, each time

export type Count = Omit<Voters, keyof Reading | 'settled'>;
/** `of`: the wallet behind each numbered account that voted. `parents`: those wallets, and whether several people share each. `traced`: wallets whose vote was looked up in the block it came in.
 * `failed`: ended votes that could not be read and wallets that could not be traced, the one tried longest ago first. */
export interface VotersReading { open: Record<number, Count>; of: Record<Hex, NonNullable<Voter['of']>>; parents: Record<Hex, boolean>; traced: Hex[]; failed: (number | Hex)[] }

type Ballot = { type: 'Standard'; asStandard: { vote: { isAye: boolean; conviction: { index: number } }; balance: Value } }
  | { type: 'Split'; asSplit: { aye: Value; nay: Value } }
  | { type: 'SplitAbstain'; asSplitAbstain: { aye: Value; nay: Value; abstain: Value } };

function ballotsOf(voting: Value): [Value, Ballot][] {
  if (voting.type === 'Delegating') return [];
  if (voting.type !== 'Casting') throw new Error('A vote came in another shape');
  return voting.inner.get('votes') as unknown as [Value, Ballot][];
}

export function voter(id: Hex, ballot: Ballot, handed: bigint, period: number): Voter {
  if (ballot.type === 'Standard') {
    const { vote, balance } = ballot.asStandard, amount = balance.toBigInt(), lock = vote.conviction.index, weight = (lock ? amount * BigInt(lock) : amount / 10n) + handed;
    return { id, amount: String(amount), yes: vote.isAye ? String(weight) : '0', no: vote.isAye ? '0' : String(weight), abstain: '0', handed: String(handed), lock, lock_ms: lock ? period * 2 ** (lock - 1) * 3000 : 0, of: null };
  }
  const split = ballot.type === 'Split' ? ballot.asSplit : ballot.asSplitAbstain, yes = split.aye.toBigInt(), no = split.nay.toBigInt(), abstain = ballot.type === 'Split' ? 0n : ballot.asSplitAbstain.abstain.toBigInt();
  return { id, amount: String(yes + no + abstain), yes: String(yes / 10n), no: String(no / 10n), abstain: String(abstain / 10n), handed: '0', lock: 0, lock_ms: 0, of: null };
}

/** The VARA a ballot puts behind the vote, before any lock counts: also what abstains. */
export function behind(ballot: Ballot, handed: bigint): bigint {
  if (ballot.type === 'Standard') return ballot.asStandard.vote.isAye ? ballot.asStandard.balance.toBigInt() + handed : 0n;
  return ballot.type === 'Split' ? ballot.asSplit.aye.toBigInt() : ballot.asSplitAbstain.aye.toBigInt() + ballot.asSplitAbstain.abstain.toBigInt();
}

/** Tries each wallet as the one a voter belongs to. The chain makes the address of a numbered account out of the wallet's own, so a match is proof. */
export async function numbered(voters: Set<Hex>, wallets: Set<Hex>, shared: Set<Hex>, { of, parents }: Pick<VotersReading, 'of' | 'parents'>, hash: (bytes: Uint8Array) => { toHex(): string }, numbers = 256) {
  for (const id of wallets) {
    const bytes = Buffer.concat([Buffer.from('modlpy/utilisuba'), Buffer.from(id.slice(2), 'hex'), Buffer.alloc(2)]);
    for (let number = 0; number < numbers; number++) {
      if (number % 4096 === 0) await setImmediate();
      bytes.writeUInt16LE(number, 48);
      const child = hash(bytes).toHex() as Hex;
      if (!voters.has(child)) continue;
      parents[id] = shared.has(id) || !!parents[id];
      of[child] = { id, number, shared: parents[id] };
    }
  }
}

const weight = (item: Voter) => BigInt(item.yes) + BigInt(item.no);
/** Brings a hundredth of the votes or more, and belongs to nobody known so far. */
export const lone = ({ yes, no }: Pick<Count, 'yes' | 'no'>, item: Voter, of: VotersReading['of']) => !of[item.id] && weight(item) > 0n && weight(item) * 100n >= BigInt(yes) + BigInt(no);

async function counts(at: Head['at'], tallies: Map<number, Value>, shared: Set<Hex>): Promise<Count[]> {
  const lists = new Map([...tallies.keys()].map((index) => [index, { items: [] as Voter[], support: 0n }]));
  const [entries, keys] = await Promise.all([at.query.convictionVoting!.votingFor!.entries(), at.query.multisig?.multisigs?.keys() ?? []]);
  for (const { args } of keys) shared.add(args[0]!.toHex());
  const period = (at.consts.convictionVoting!.voteLockingPeriod as unknown as Value).toNumber();
  for (const [{ args }, entry] of entries) {
    const voting = entry as unknown as Value;
    for (const [index, ballot] of ballotsOf(voting)) {
      const list = lists.get(index.toNumber()), handed = voting.inner.get('delegations');
      list?.items.push(voter(args[0]!.toHex(), ballot, handed.get('votes').toBigInt(), period));
      if (list) list.support += behind(ballot, handed.get('capital').toBigInt());
    }
  }
  return [...lists].map(([index, { items, support }]) => {
    const tally = tallies.get(index)!, yes = items.reduce((sum, v) => sum + BigInt(v.yes), 0n), no = items.reduce((sum, v) => sum + BigInt(v.no), 0n);
    items.sort((a, b) => Number(weight(b) - weight(a)));
    return { index, items, yes: String(yes), no: String(no), adds_up: yes === tally.get('ayes').toBigInt() && no === tally.get('nays').toBigInt() && support === tally.get('support').toBigInt() };
  });
}

/** Everybody at work in the block a wallet's vote came in, which is looked for between two others. */
async function castWith(api: ApiPromise, id: Hex, index: number, before: number, by: number) {
  const at = async (block: number) => (await api.at(await hashOf(block))).query;
  while (by - before > 1) {
    const middle = Math.floor((before + by) / 2), held = await (await at(middle)).convictionVoting!.votingFor!.entries(id);
    if (held.some(([, voting]) => ballotsOf(voting as unknown as Value).some(([vote]) => vote.toNumber() === index))) by = middle; else before = middle;
  }
  const events = await (await at(by)).system!.events!() as unknown as { event: { section: string; method: string; data: Value[] } }[];
  const named = (name: string, place: number) => events.flatMap(({ event }) => (`${event.section}.${event.method}` === name ? [event.data[place]!.toHex()] : []));
  return { signers: named('transactionPayment.TransactionFeePaid', 0), shared: named('multisig.MultisigExecuted', 2) };
}

export async function readVoters(head: Head, last: VotersReading | null, db: Database.Database): Promise<VotersReading> {
  const shared = new Set<Hex>(), known = { of: { ...last?.of }, parents: { ...last?.parents } }, traced = new Set(last?.traced), failed = new Set(last?.failed), tallies = new Map<number, Value>();
  for (const [{ args }, info] of await head.item('referenda.referendumInfoFor').entries()) {
    const vote = info.unwrap();
    if (vote.type === 'Ongoing') tallies.set(args[0]!.toNumber(), vote.inner.get('tally'));
  }
  const open = await counts(head.at, tallies, shared), stored = db.prepare<[string], string>('SELECT json FROM facts WHERE key GLOB ? AND json IS NOT NULL').pluck();
  const { votes } = JSON.parse(stored.get('votes') ?? '{"votes":[]}') as VotesReading, counted = [...open, ...stored.all('voters:*').map((json) => JSON.parse(json) as Count)];
  const order = [...failed], fresh: { block: number; value: Count }[] = [], miss = (one: number | Hex) => { failed.delete(one); failed.add(one); };
  let library: Promise<ApiPromise | null> | undefined;
  const past = () => library ??= connect(archive).catch(() => null);
  try {
    const held = new Set(counted.map(({ index }) => index));
    for (const { index, ended_block } of votes.filter((vote) => vote.ended_block !== null && !held.has(vote.index)).sort((a, b) => order.indexOf(a.index) - order.indexOf(b.index)).filter(({ index }, i) => !i || !order.includes(index)).slice(0, A_PASS)) {
      const api = await past();
      if (!api) break;
      try {
        const block = ended_block! - 1, at = await api.at(await hashOf(block)), vote = (await at.query.referenda!.referendumInfoFor!(index) as unknown as Value).unwrap();
        if (vote.type !== 'Ongoing') throw new Error('It was not open in this block');
        const value = (await counts(at, new Map([[index, vote.inner.get('tally')]]), shared))[0]!;
        if (!value.adds_up) throw new Error('The wallets do not add up to the count');
        fresh.push({ block, value });
        counted.push(value);
        failed.delete(index);
      } catch { miss(index); }
    }
    const voters = new Set(counted.flatMap(({ items }) => items.map(({ id }) => id))), hash = (bytes: Uint8Array) => head.api.registry.hash(bytes);
    await numbered(voters, new Set([...voters, ...shared, ...Object.keys(known.parents)]), shared, known, hash);
    // A lone wallet is looked up once: the block its vote came in shows who sent it.
    const tried = new Set(traced), sorted = counted.sort((a, b) => b.index - a.index);
    for (let left = A_PASS; left; left--) {
      const [next] = sorted.flatMap((count) => {
        const vote = votes.find(({ index }) => index === count.index);
        return vote ? count.items.filter((v) => lone(count, v, known.of) && !tried.has(v.id)).map(({ id }) => ({ id, vote })) : [];
      }).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      // One that failed before has a pass to itself, so that it neither holds up the others nor asks for much.
      if (!next || (left < A_PASS && order.includes(next.id))) break;
      const api = await past();
      if (!api) break;
      tried.add(next.id);
      try {
        const { id, vote } = next, found = await castWith(api, id, vote.index, vote.submitted_block - 1, vote.ended_block === null ? head.block : vote.ended_block - 1);
        for (const wallet of found.shared) shared.add(wallet);
        await numbered(voters, new Set([...found.signers, ...found.shared]), shared, known, hash, 65_536);
        traced.add(id);
        failed.delete(id);
      } catch { miss(next.id); }
    }
  } finally {
    await (await library)?.disconnect().catch(() => undefined);
  }
  for (const one of Object.values(known.of)) one.shared ||= shared.has(one.id);
  // Kept only now: a pass that is cut short is made again in full, with every shared wallet it saw.
  for (const fact of fresh) putFact(db, 'voters:' + fact.value.index, fact);
  return { open: Object.fromEntries(open.map((one) => [one.index, one])), ...known, traced: [...traced], failed: [...failed] };
}
