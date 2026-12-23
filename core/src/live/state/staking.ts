import type { Hex, ValidatorEra, Validators, Waiting } from '../types.js';
import { firstBlocks, shortId, stateAt, timesOf, uint, varaText, type Head, type Value } from './rpc.js';

/** `backers` holds, for every account with VARA behind a validator, the places of those validators in `items`. */
export interface ValidatorsReading extends Omit<Validators, 'ok' | 'payouts' | 'block' | 'read_at'> { backers: Record<Hex, number[]>; waiting: Waiting[] }
export interface PayoutsReading { era: number; from_era: number; to_era: number; waiting: Waiting[] }

const constant = (head: Head, name: string) => (head.at.consts.staking![name] as unknown as Value).toNumber();
const activeEra = async (head: Head) => (await head.item('staking.activeEra')()).unwrap();
const pointsIn = (era: Value) => new Map([...era.get('individual') as unknown as Map<Value, Value>].map(([id, points]) => [id.toHex(), points.toNumber()]));

/** The names accounts gave themselves on chain. One that belongs to another carries both names. */
async function namesOf(head: Head, ids: Hex[]): Promise<(string | null)[]> {
  const text = (data: Value) => Buffer.from((data.toJSON() as { raw?: Hex }).raw?.slice(2) ?? '', 'hex').toString('utf8').replace(/\p{C}/gu, '').trim();
  const owners = (await head.item('identity.superOf').multi(ids)).map((owner) => owner.isNone ? null : owner.unwrap() as unknown as [Value, Value]);
  const identities = await head.item('identity.identityOf').multi(ids.map((id, at) => owners[at]?.[0] ?? id));
  return identities.map((identity, at) => [
    identity.isNone ? '' : text((identity.unwrap() as unknown as [Value])[0].get('info').get('display')), owners[at] ? text(owners[at][1]) : '',
  ].filter(Boolean).join(' / ') || null);
}

const startsOf = (head: Head, eras: number[]) => firstBlocks(eras.map((era) => ({
  key: head.item('staking.activeEra').key(), before: 0, by: head.block, holds: (raw) => raw !== null && uint(raw.slice(0, 10)) >= era,
})));

/** The first era of a silence that began before the eras the chain still holds. The archive node has the older ones, as they stood when `era` started. */
async function silentSince(head: Head, id: Hex, era: number): Promise<number> {
  const [block] = await startsOf(head, [era]) as [number], older = Array.from({ length: constant(head, 'historyDepth') }, (_, back) => era - 1 - back);
  const states = await stateAt(older.flatMap((past) => [head.item('staking.erasRewardPoints').key(past), head.item('staking.erasValidatorPrefs').key(past, id)]).map((key) => ({ block, key })));
  // Only elected validators have prefs for an era, and only those that earned points are in its list.
  const end = older.findIndex((_, at) => { const [points, elected] = states.slice(2 * at) as [Hex | null, Hex | null]; return !points || !elected || points.includes(id.slice(2)); });
  return end < 0 ? silentSince(head, id, older.at(-1)!) : era - end;
}

/** Points per validator for every completed era the chain holds. They change only when an era ends. */
export async function readValidators(head: Head, last: ValidatorsReading | null): Promise<ValidatorsReading> {
  const active = await activeEra(head), era = active.get('index').toNumber(), depth = constant(head, 'historyDepth'), eras = Array.from({ length: depth }, (_, at) => era - depth + at), latest = era - 1;
  if (last?.era === era) return last;
  const points = (await head.item('staking.erasRewardPoints').multi(eras)).map(pointsIn);
  const elected = (await Promise.all(eras.map((past) => head.item('staking.erasStakersOverview').entries(past)))).map((rows) => new Map(rows.map(([{ args }, stake]) => [args[1]!.toHex(), stake.unwrap()])));
  const ids = [...new Set(elected.flatMap((era) => [...era.keys()]))].sort(), names = await namesOf(head, ids);
  const prefs = await head.item('staking.erasValidatorPrefs').multi(ids.map((id) => [latest, id]));
  const items = await Promise.all(ids.map(async (id, at): Promise<ValidatorEra> => {
    const row = eras.map((_, index) => elected[index]!.has(id) ? points[index]!.get(id) ?? 0 : null), stake = elected.at(-1)!.get(id);
    const silent = row.length - 1 - row.findLastIndex((earned) => earned !== 0);
    return {
      id, name: names[at]!, points: row, bonded: stake?.get('total').toBigInt().toString() ?? '0', backers: stake?.get('nominatorCount').toNumber() ?? 0,
      commission: stake ? (prefs[at]!.get('commission') as unknown as { toNumber(): number }).toNumber() / 1e7 : null, silent_eras: silent < depth ? silent : era - await silentSince(head, id, eras[0]!),
    };
  }));

  const backers: Record<Hex, number[]> = {};
  for (const [{ args }, page] of await head.item('staking.erasStakersPaged').entries(latest)) {
    for (const { who } of page.unwrap().get('others') as unknown as { who: Value }[]) (backers[who.toHex()] ??= []).push(ids.indexOf(args[1]!.toHex()));
  }
  const silent = items.filter(({ silent_eras }) => silent_eras), since = await startsOf(head, silent.map(({ silent_eras }) => era - silent_eras)), times = await timesOf(since);
  return {
    era, era_ts: active.get('start').unwrap().toNumber(), eras, items, backers,
    waiting: silent.map(({ id, name, silent_eras, backers, bonded }, at): Waiting => ({
      key: 'validator:' + id, kind: 'validator', state: 'No points', who: id, other: null, value: null, since_block: since[at]!, since_ts: times.get(since[at]!)!, until_block: null, until_ts: null, href: '/staking',
      title: `Validator ${name ?? shortId(id)} has earned its backers nothing for ${silent_eras} ${silent_eras > 1 ? 'eras in a row' : 'era'}`,
      action: 'Its operator can bring it back, and each backer can choose other validators', facts: { silent_eras, backers, bonded: varaText(BigInt(bonded)) },
    })),
  };
}

/** Rewards nobody has paid out more than a day after their era ended. After the last era the chain holds they are gone. */
export async function readPayouts(head: Head, last: PayoutsReading | null): Promise<PayoutsReading> {
  const active = await activeEra(head), era = active.get('index').toNumber(), depth = constant(head, 'historyDepth');
  if (last?.era === era && !last.waiting.length) return last;
  const eras = Array.from({ length: depth - 2 }, (_, at) => era - depth + at);
  const unpaid = (await Promise.all(eras.map(async (past) => {
    const [reward, points, stakes, claims] = await Promise.all([
      head.item('staking.erasValidatorReward')(past), head.item('staking.erasRewardPoints')(past), head.item('staking.erasStakersOverview').entries(past), head.item('staking.claimedRewards').entries(past),
    ]);
    const earned = pointsIn(points), paid = new Map(claims.map(([{ args }, pages]) => [args[1]!.toHex(), (pages.toJSON() as number[]).length]));
    return stakes.flatMap(([{ args }, stake]) => {
      const id = args[1]!.toHex(), pages = Math.max(1, stake.unwrap().get('pageCount').toNumber()), done = paid.get(id) ?? 0;
      return earned.has(id) && done < pages ? [{ past, id, pages: pages - done, value: done ? null : reward.unwrap().toBigInt() * BigInt(earned.get(id)!) / points.get('total').toBigInt() }] : [];
    });
  }))).flat();
  const names = await namesOf(head, unpaid.map(({ id }) => id)), since = await startsOf(head, unpaid.map(({ past }) => past + 1)), times = await timesOf(since);
  const session = (head.at.consts.babe!.epochDuration as unknown as Value).toNumber() * (head.at.consts.babe!.expectedBlockTime as unknown as Value).toNumber();
  return {
    era, from_era: eras[0]!, to_era: eras.at(-1)!,
    waiting: unpaid.map(({ past, id, pages, value }, at): Waiting => {
      // The next era is planned one session before it starts, and planning drops the oldest one.
      const until_ts = active.get('start').unwrap().toNumber() + ((past + depth + 1 - era) * constant(head, 'sessionsPerEra') - 1) * session;
      return {
        key: `payout:${past}:${id}`, kind: 'payout', state: 'Not paid out', title: `Validator ${names[at] ?? shortId(id)} and its backers have not been paid for era ${past}`, who: id, other: null, value: value === null ? null : String(value),
        since_block: since[at]!, since_ts: times.get(since[at]!)!, until_block: head.block + Math.round((until_ts - head.ts) / head.block_ms), until_ts, action: 'Anyone can send the call that pays it out', href: '/staking', facts: { era: past, pages },
      };
    }),
  };
}
