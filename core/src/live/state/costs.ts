import type { Costs } from '../types.js';
import type { Head, Value } from './rpc.js';

const VARA = 1_000_000_000_000, who = '0x' + '01'.repeat(32), other = '0x' + '02'.repeat(32);

export async function readCosts({ api, at, item }: Head): Promise<Pick<Costs, 'items'>> {
  const { tx, genesisHash, runtimeVersion } = api, era = api.createType('ExtrinsicEra', 0);
  const calls = {
    send: () => tx.balances!.transferKeepAlive!(other, VARA),
    vote: () => tx.convictionVoting!.vote!(108, { Standard: { vote: { aye: true, conviction: 'Locked1x' }, balance: VARA } }),
    join: () => tx.nominationPools!.join!(VARA, 29),
    collect: () => tx.nominationPools!.claimPayout!(),
    back: async () => {
      const targets = ((await item('session.validators')()).toJSON() as string[]).slice(0, 16);
      if (targets.length !== 16) throw new Error('Too few validators');
      return tx.staking!.nominate!(targets);
    },
    write: () => tx.gear!.sendMessage!(other, '0x', 10_000_000_000, 0, true),
  };
  const fees = await Promise.allSettled((Object.keys(calls) as (keyof typeof calls)[]).map(async (key) => {
    const call = await calls[key]();
    call.signFake(who, { blockHash: genesisHash, genesisHash, nonce: 0, runtimeVersion, era, tip: 0 });
    const bytes = call.toU8a(), info = await at.call.transactionPaymentApi!.queryInfo!(bytes, bytes.length) as unknown as Value;
    return { key, fee: String(info.get('partialFee').toBigInt()) };
  }));
  const items = fees.flatMap((result) => result.status === 'fulfilled' && result.value.fee !== '0' ? [result.value] : []);
  if (!items.length) throw new Error('The chain gave no fees');
  return { items };
}
