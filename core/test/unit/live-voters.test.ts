import { expect, test } from 'vitest';

import type { Value } from '../../src/live/state/rpc.js';
import { behind, lone, numbered, voter } from '../../src/live/state/voters.js';

test('counts a lock, votes handed on and a split, and finds the wallet behind a numbered account', async () => {
  const units = (n: bigint) => ({ toBigInt: () => n }) as Value, id = '0x' + '00'.repeat(32), child = '0xf387893dde191f3a4040eb3c0f2e86a41014b012c23120de20416325e2019366';
  const ballot = (index: number, isAye: boolean) => ({ type: 'Standard', asStandard: { vote: { isAye, conviction: { index } }, balance: units(105n) } }) as const, split = { type: 'SplitAbstain', asSplitAbstain: { aye: units(30n), nay: units(45n), abstain: units(20n) } } as const;
  expect(voter(id, ballot(0, true), 0n, 10)).toMatchObject({ yes: '10', no: '0', lock_ms: 0 });
  expect(voter(id, ballot(3, false), 7n, 10)).toMatchObject({ yes: '0', no: '322', handed: '7', lock_ms: 120000 });
  expect(voter(child, split, 7n, 10)).toMatchObject({ amount: '95', yes: '3', no: '4', abstain: '2', handed: '0' });
  expect([behind(ballot(3, true), 7n), behind(ballot(3, false), 7n), behind(split, 7n)]).toEqual([112n, 0n, 50n]);
  expect(['1000', '1001'].map((yes) => lone({ yes, no: '0' }, voter(id, ballot(0, true), 0n, 10), {}))).toEqual([true, false]);
  // the name of the kind of account, the wallet, and the number in two bytes: what the chain hashes for it
  const hashed = Buffer.from('modlpy/utilisuba').toString('hex') + '00'.repeat(32) + 'ff00', known = { of: {}, parents: {} };
  await numbered(new Set([id, child]), new Set([id]), new Set([id]), known, (bytes) => ({ toHex: () => Buffer.from(bytes).toString('hex') === hashed ? child : '0x' }));
  expect(known).toEqual({ of: { [child]: { id, number: 255, shared: true } }, parents: { [id]: true } });
});
