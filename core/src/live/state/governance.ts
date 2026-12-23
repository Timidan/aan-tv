import { KNOWN } from '../names.js';
import type { Hex, OpenVote, Vote, Waiting } from '../types.js';
import { archive, connect, grouped, hashOf, shortId, timeOf, timesOf, varaText, type Head, type Value } from './rpc.js';

/** What a call does. `words` follow "would"; `calls` are the chain's names for what it is made of. */
interface Asked { words: string; to: Hex | null; value: string | null; calls: string[] }
interface Call { section: string; method: string; args: Value[] }

const list = (value: Value | undefined) => value as unknown as Iterable<Call>;

/** Most of a vote is kept from one reading to the next. Raise this when what is kept, or its words, change. */
const WORDING = 5;
const brief = (id: Hex) => id.slice(0, 6) + '…' + id.slice(-4);
/** An account: some runtimes write it bare, others inside an address. */
const account = (value: Value) => (value.inner ?? value).toHex();
/** Text that a stranger put on the chain, on one line and cut short. */
const quoted = (value: Value) => { const text = Buffer.from(value.toHex().slice(2), 'hex').toString('utf8').replace(/[\p{C}\s]+/gu, ' ').trim(); return `“${text.length > 300 ? text.slice(0, 300) + '…' : text}”`; };

/** Plain words where the call itself proves them, else the name of the call. */
function read(call: Call): Asked {
  const { section, method, args } = call, name = `${section}.${method}`, [first, second] = args as [Value, Value], plain = (words: string): Asked => ({ words, to: null, value: null, calls: [name] });
  switch (name) {
    case 'treasury.spend': case 'treasury.spendLocal': {
      const [amount, to] = (method === 'spend' ? args.slice(1) : args) as [Value, Value], id = (method === 'spend' ? to : to.inner).toHex();
      return { ...plain(`pay ${varaText(amount.toBigInt())} from the treasury to ${shortId(id)}`), to: id, value: amount.toBigInt().toString() };
    }
    case 'system.setCode': case 'system.setCodeWithoutChecks': return plain('replace the rules of the chain');
    case 'system.authorizeUpgrade': return plain('allow new rules for the chain');
    case 'system.remark': case 'system.remarkWithEvent': return plain(`agree to the text ${quoted(first)}`);
    case 'gear.sendMessage': return plain(`give an order to the program ${KNOWN.get(first.toHex())?.label ?? brief(first.toHex())}`);
    case 'gearEthBridge.pause': return plain('pause the bridge to Ethereum');
    case 'gearEthBridge.unpause': return plain('start the bridge to Ethereum again');
    case 'gearEthBridge.sendEthMessage': return plain('send an order to Ethereum over the bridge');
    case 'gearEthBridge.bindDestination': return plain("name the bridge's contract on Ethereum");
    case 'gearEthBridge.setFee': return plain(`set the fee of the bridge to ${varaText(first.toBigInt())}`);
    case 'beefy.setNewGenesis': return plain('restart the proofs that the bridge relies on');
    case 'grandpaSigner.scheduleRequest': return plain('have the validators sign a message');
    case 'staking.setValidatorCount': return plain(`set the number of validators to ${first.toNumber()}`);
    case 'staking.increaseValidatorCount': return plain(first.toNumber() === 1 ? 'add one place for a validator' : `add ${first.toNumber()} places for validators`);
    case 'staking.cancelDeferredSlash': return plain('cancel a fine planned for a validator');
    case 'staking.chillOther': return plain(`stop ${brief(account(first))} from being picked as a validator`);
    case 'staking.setStakingConfigs': return plain('change the rules of staking');
    case 'stakingRewards.setTargetInflation': return plain(`aim for ${first.toNumber() * 100 / second.toNumber()}% new VARA a year`);
    case 'stakingRewards.alignSupply': return plain(`bring all the VARA there is to ${varaText(first.toBigInt())}`);
    case 'nominationPools.setConfigs': return plain('change the rules of staking pools');
    case 'nominationPools.createWithPoolId': return plain('open a staking pool');
    case 'nominationPools.setState': case 'nominationPools.setCommission': case 'nominationPools.setClaimPermission': return plain('set the terms of a staking pool');
    case 'fellowshipCollective.promoteMember': return plain('raise the rank of experts');
    case 'fellowshipCollective.removeMember': return plain('take a member out of the group of experts');
    case 'vesting.forceRemoveVestingSchedule': return plain(`end the lock on VARA held by ${brief(account(first))}`);
    case 'vesting.vestedTransfer': return plain(`move ${varaText(second.get('locked').toBigInt())} to ${brief(account(first))}, released bit by bit`);
    case 'balances.transferAllowDeath': case 'balances.transferKeepAlive': return plain(`move ${varaText(second.toBigInt())} to ${brief(account(first))}`);
    case 'balances.burn': return plain(`destroy ${varaText(first.toBigInt())} for good`);
    case 'proxy.addProxy': return plain('let one account act for another');
    case 'referenda.cancel': return plain(`stop vote ${first.toNumber()}`);
    case 'whitelist.dispatchWhitelistedCallWithPreimage': case 'utility.withWeight': return read(first as unknown as Call);
    case 'utility.dispatchAs': case 'utility.asDerivative': return read(second as unknown as Call);
    case 'utility.batch': case 'utility.batchAll': case 'utility.forceBatch': {
      const parts = [...list(first)].map(read), often = new Map<string, number>(), paid = parts.filter(({ value }) => value !== null);
      for (const { words } of parts) often.set(words, (often.get(words) ?? 0) + 1);
      const said = [...often].map(([words, times]) => times === 1 ? words : `${words} (${times === 2 ? 'twice' : `${times} times`})`), rest = [...often.values()].slice(2).reduce((sum, times) => sum + times, 0);
      return {
        words: said.length > 3 ? `${said[0]}, ${said[1]} and do ${rest} more things` : said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0] ?? 'do nothing', calls: [...new Set(parts.flatMap((part) => part.calls))],
        to: new Set(paid.map(({ to }) => to)).size === 1 ? paid[0]!.to : null, value: paid.length ? paid.reduce((sum, { value }) => sum + BigInt(value!), 0n).toString() : null,
      };
    }
    default: return plain(`call ${name}`);
  }
}

/** Reads the call a vote is about, from the state that still holds it. `calls` is empty when it is not on the chain, and null when this runtime cannot make sense of it. */
async function askedBy(at: Head['at'], proposal: Value): Promise<Pick<Vote, 'words' | 'to' | 'value' | 'calls'>> {
  const stored = async (hash: unknown, len: unknown) => { const found = await at.query.preimage!.preimageFor!([hash, len]) as unknown as Value; return found.isNone ? null : found.unwrap(); };
  const inside = async (bytes: Value | null): Promise<Pick<Vote, 'words' | 'to' | 'value' | 'calls'>> => {
    if (!bytes) return { words: null, to: null, value: null, calls: [] };
    let hidden: Promise<Value | null>;
    try {
      const call = at.registry.createType('Call', (bytes as unknown as { toU8a(bare: boolean): Uint8Array }).toU8a(true)) as unknown as Call;
      if (call.section !== 'whitelist' || call.method !== 'dispatchWhitelistedCall') return read(call);
      hidden = stored(call.args[0], call.args[1]); // the experts can approve a call by its hash alone, and keep the call itself beside it
    } catch {
      return { words: null, to: null, value: null, calls: null };
    }
    return inside(await hidden);
  };
  return inside(proposal.type === 'Inline' ? proposal.inner : proposal.type === 'Lookup' ? await stored(proposal.inner.get('hash_') ?? proposal.inner.get('hash'), proposal.inner.get('len')) : null);
}

const BILLION = 1_000_000_000; // the chain counts shares in parts of it
/** The share that a kind of vote needs once `x` of its time is over, both in billionths. It falls as time goes by. */
export function threshold(curve: Value, x: number): number {
  const at = (field: string) => Number(curve.inner.get(field).toString());
  if (curve.type === 'LinearDecreasing') return Math.round(at('ceil') - Math.min(x, at('length')) / at('length') * (at('ceil') - at('floor')));
  if (curve.type === 'SteppedDecreasing') return Math.max(at('end'), at('begin') - at('step') * Math.floor(x / at('period')));
  return Math.round(Math.min(BILLION, Math.max(0, at('factor') / (x + at('xOffset')) * BILLION + at('yOffset'))));
}

type Blocks = Omit<OpenVote, 'until_ts' | 'deciding_ts' | 'enough_ts'>;
/** How an open vote stands at this block, counted as the chain counts it, and about when that changes on the votes so far. The block that the chain itself notes for its next look is no use: after every new vote it is only the next one. */
export function standing(head: Pick<Head, 'at' | 'block'>, vote: Value, track: Value, couldVote: bigint): Blocks {
  const last = (field: string) => track.get(field).toNumber(), submitted = vote.get('submitted').toNumber(), deciding = vote.get('deciding');
  if (deciding.isNone) {
    const stage = vote.get('decisionDeposit').isNone ? 'deposit' : vote.get('inQueue').toJSON() ? 'queued' : 'preparing';
    const until = { deposit: submitted + (head.at.consts.referenda!.undecidingTimeout as unknown as Value).toNumber(), preparing: submitted + last('preparePeriod'), queued: null };
    return { stage, passes: null, until_block: until[stage], deciding_block: null, enough_block: null, needs_now: null, needs_at_close: null };
  }
  const since = deciding.unwrap().get('since').toNumber(), confirmed = deciding.unwrap().get('confirming'), close = since + last('decisionPeriod'), confirm = last('confirmPeriod');
  const [ayes, nays, support] = ['ayes', 'nays', 'support'].map((field) => vote.get('tally').get(field).toBigInt()) as [bigint, bigint, bigint];
  const share = (part: bigint, of: bigint) => of ? Number(part * BigInt(BILLION) / of) : BILLION; // to the chain, none of none is all: vote 80 passed without a vote
  const needs = (block: number) => { const x = Math.min(BILLION, Math.floor((block - since) * BILLION / (close - since))); return { approval: threshold(track.get('minApproval'), x), support: threshold(track.get('minSupport'), x) }; };
  const holds = (block: number) => { const least = needs(block); return share(ayes, ayes + nays) >= least.approval && share(support, couldVote) >= least.support; };
  const now = holds(head.block), shares = ({ approval, support }: ReturnType<typeof needs>) => ({ approval: approval / BILLION, support: support / BILLION });
  let enough = now ? confirmed.isNone ? head.block : confirmed.unwrap().toNumber() - confirm : null;
  if (!now && holds(close)) {
    let low = head.block + 1, high = close;
    while (low < high) { const middle = low + Math.floor((high - low) / 2); if (holds(middle)) high = middle; else low = middle + 1; }
    enough = low;
  }
  return { stage: now && !confirmed.isNone ? 'confirming' : 'deciding', passes: enough !== null, until_block: enough === null ? close : enough + confirm, deciding_block: since, enough_block: enough, needs_now: shares(needs(head.block)), needs_at_close: shares(needs(close)) };
}

const ENDS: Record<string, Vote['state']> = { Approved: 'passed', Rejected: 'rejected', TimedOut: 'timed_out', Cancelled: 'cancelled', Killed: 'killed' };
export interface VotesReading { wording: number; votes: Vote[]; total: number; waiting: Waiting[] }
const PASS = 30; // ended votes read at a time: only their runtimes are in memory together

/** Every vote there has been, newest first, and the open ones as rows of what is waiting. The chain keeps only the end of one that is over; the block before that still holds what it asked for and how it stood, so each is read once from the archive and kept. One that cannot be read is left out, which `total` shows, and tried again the next time. */
export async function readVotes(head: Head, last: VotesReading | null): Promise<VotesReading> {
  const tracks = new Map((head.at.consts.referenda!.tracks as unknown as [Value, Value][]).map(([id, track]) => [id.toNumber(), track]));
  const before = new Map((last?.wording === WORDING ? last.votes : []).map((vote) => [vote.index, vote])), kept = [...before.values()].filter(({ state }) => state !== 'open'), done = new Set(kept.map(({ index }) => index));
  const every = (await head.item('referenda.referendumInfoFor').entries()).map(([{ args }, info]) => ({ index: args[0]!.toNumber(), info: info.unwrap() })).sort((a, b) => b.index - a.index);
  const fresh = every.filter(({ index }) => !done.has(index)), over = fresh.filter(({ info }) => info.type !== 'Ongoing').slice(0, PASS);
  async function describe(at: Head['at'], index: number, vote: Value, state: Vote['state'], ended_block: number | null) {
    const tally = vote.get('tally'), track = tracks.get(vote.get('track').toNumber()), known = before.get(index), { words, calls, to, value } = known?.calls?.length ? known : await askedBy(at, vote.get('proposal'));
    const [issued, asleep] = await Promise.all([at.query.balances!.totalIssuance!(), at.query.balances!.inactiveIssuance?.()]) as unknown as [Value, Value | undefined], could = issued.toBigInt() - (asleep?.toBigInt() ?? 0n);
    return {
      index, state, track: track?.get('name').toString().replaceAll('\0', '') ?? null, words, calls, to, value, who: vote.get('submissionDeposit').get('who').toHex(), submitted_block: vote.get('submitted').toNumber(), ended_block,
      ayes: tally.get('ayes').toBigInt().toString(), nays: tally.get('nays').toBigInt().toString(), support: tally.get('support').toBigInt().toString(), could_vote: could.toString(),
      open: state === 'open' && track ? standing(head, vote, track, could) : null, deposit: track?.get('decisionDeposit').toBigInt() ?? 0n,
    };
  }
  const read = await Promise.all(fresh.filter(({ info }) => info.type === 'Ongoing').map(({ index, info }) => describe(head.at, index, info.inner, 'open', null)));
  const past = over.length ? await connect(archive).catch(() => null) : null;
  try {
    for (let from = 0; past && from < over.length; from += 6) for (const one of await Promise.allSettled(over.slice(from, from + 6).map(async ({ index, info }) => {
      const ended = (info.type === 'Killed' ? info.inner : (info.inner as unknown as [Value])[0]).toNumber(), at = await past.at(await hashOf(ended - 1)), then = (await at.query.referenda!.referendumInfoFor!(index) as unknown as Value).unwrap();
      if (then.type !== 'Ongoing' || !ENDS[info.type]) throw new Error(`Vote ${index} cannot be told from the block before it ended`);
      return describe(at, index, then.inner, ENDS[info.type]!, ended);
    }))) if (one.status === 'fulfilled') read.push(one.value);
  } finally {
    await past?.disconnect();
  }
  const blocks = read.flatMap(({ submitted_block, ended_block, open }) => [submitted_block, ended_block, open?.deciding_block, open?.enough_block]).filter((block) => block != null && block < head.block);
  const times = await timesOf([...new Set(blocks as number[])]), when = (block: number | null) => block === null ? null : times.get(block) ?? timeOf(head, block);
  const waiting: Waiting[] = [], votes = read.map(({ deposit, ...vote }): Vote => {
    const open = vote.open && { ...vote.open, until_ts: when(vote.open.until_block), deciding_ts: when(vote.open.deciding_block), enough_ts: when(vote.open.enough_block) }, told: Vote = { ...vote, open, submitted_ts: when(vote.submitted_block)!, ended_ts: when(vote.ended_block) };
    if (open) waiting.push(row(told, open, deposit));
    return told;
  });
  return { wording: WORDING, votes: [...votes, ...kept].sort((a, b) => b.index - a.index), total: every.length, waiting };
}

const STATES: Record<OpenVote['stage'], [state: string, then: string]> = {
  deposit: ['Waiting for a deposit', 'Dropped, if nobody pays it'], preparing: ['Preparing', 'Deciding can begin'], queued: ['In the queue', 'Deciding begins, once a place is free'],
  deciding: ['Deciding', 'Ends without passing, on the votes so far'], confirming: ['Confirming', 'Passes, on the votes so far'],
};
function row({ index, words, calls, who, to, value, track, submitted_block, submitted_ts }: Vote, { stage, passes, until_block, until_ts, deciding_block, deciding_ts, enough_block, enough_ts }: OpenVote, deposit: bigint): Waiting {
  const [since_block, since_ts] = stage === 'confirming' ? [enough_block, enough_ts] : stage === 'deciding' ? [deciding_block, deciding_ts] : [submitted_block, submitted_ts], [state, then] = STATES[stage];
  return {
    key: 'referendum:' + index, kind: 'referendum', state, title: `Referendum ${index} would ${words ?? (calls ? 'make a call that is not on chain, so it cannot be read' : 'make a call that cannot be decoded')}`,
    who, other: to, value, since_block, since_ts, until_block, until_ts, href: '/referenda/' + index,
    action: stage === 'deposit' ? `Anyone can pay the deposit of ${varaText(deposit)} without which it is dropped` : 'Anyone who holds VARA can vote', facts: { track: track?.replaceAll('_', ' ') ?? null, then: passes ? STATES.confirming[1] : then },
  };
}

/** Payments the treasury has approved and can still make. */
export async function readSpends(head: Head): Promise<{ waiting: Waiting[] }> {
  const row = (key: string, amount: Value, to: Value, rest: Pick<Waiting, 'since_block' | 'since_ts' | 'until_block' | 'until_ts' | 'action'>): Waiting => ({
    key, kind: 'spend', state: 'Approved, not paid', title: `The treasury has approved ${varaText(amount.toBigInt())} for ${shortId(to.toHex())} and not paid it`,
    who: to.toHex(), other: null, value: amount.toBigInt().toString(), ...rest, href: '/treasury', facts: {},
  });
  const spends = (await head.item('treasury.spends').entries()).map(([{ args }, spend]) => ({ index: args[0]!, spend: spend.unwrap() })).filter(({ spend }) => spend.get('status').type !== 'Attempted' && spend.get('expireAt').toNumber() > head.block);
  const starts = spends.map(({ spend }) => spend.get('validFrom').toNumber()), times = await timesOf(starts.filter((block) => block <= head.block));
  const queued = await head.item('treasury.approvals')() as unknown as Value[], proposals = await head.item('treasury.proposals').multi(queued);
  return {
    waiting: [
      ...spends.map(({ index, spend }, at) => {
        const until = spend.get('expireAt').toNumber(), since = starts[at]! <= head.block ? starts[at]! : null;
        return row('spend:' + index, spend.get('amount'), spend.get('beneficiary'), { since_block: since, since_ts: since && times.get(since)!, until_block: until, until_ts: timeOf(head, until), action: since ? 'Anyone can send the call that pays it, until it expires' : `From block ${grouped(starts[at]!)} anyone can send the call that pays it, until it expires` });
      }),
      ...proposals.map((proposal, at) => row('spend:proposal-' + queued[at], proposal.unwrap().get('value'), proposal.unwrap().get('beneficiary'), { since_block: null, since_ts: null, until_block: null, until_ts: null, action: 'The chain pays it in its next daily round, if the treasury holds enough' })),
    ],
  };
}
