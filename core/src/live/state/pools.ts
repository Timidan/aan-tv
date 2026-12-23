import { isUtf8 } from 'node:buffer';

import type { Hex, Pool } from '../types.js';
import type { Head, Value } from './rpc.js';

export interface PoolsReading { items: Omit<Pool, 'validators' | 'silent'>[] }

/** The account in which a staking pool keeps its stake. It is worked out, not asked for. */
export const accountOfPool = (id: number): Hex => {
  const account = Buffer.alloc(32);
  account.write('modlpy/nopls');
  account.writeUInt32LE(id, 13); // byte 12 stays 0; with 1 it would be the account for rewards
  return `0x${account.toString('hex')}`;
};

/** A name its owner wrote, and any owner may write anything. */
const nameOf = (written: Value) => {
  const bytes = Buffer.from(written.toHex().slice(2), 'hex');
  return isUtf8(bytes) ? [...bytes.toString().replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()].slice(0, 60).join('') || null : null;
};

/** Every staking pool: its members put VARA together, and the pool stands behind validators with it. */
export async function readPools(head: Head): Promise<PoolsReading> {
  const pools = await head.item('nominationPools.bondedPools').entries(), ids = pools.map(([{ args }]) => args[0]!.toNumber());
  if (!ids.length) throw new Error('The chain named no staking pool');
  const [names, stakes] = await Promise.all([head.item('nominationPools.metadata').multi(ids), head.item('staking.ledger').multi(ids.map(accountOfPool))]);
  return {
    items: pools.map(([, found], at) => {
      const pool = found.unwrap(), kept = (pool.get('commission').get('current') as Value), stake = stakes[at]!;
      return {
        id: ids[at]!, account: accountOfPool(ids[at]!), name: nameOf(names[at]!), state: ({ Open: 'open', Blocked: 'closed', Destroying: 'ending' } as const)[pool.get('state').type as 'Open'] ?? 'closed',
        members: pool.get('memberCounter').toNumber(), staked: stake.isNone ? '0' : String(stake.unwrap().get('active').toBigInt()), commission: kept.isNone ? 0 : (kept.unwrap() as unknown as [Value])[0].toNumber() / 1e7,
      };
    }),
  };
}
