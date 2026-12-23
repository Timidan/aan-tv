import type { Hex, Waiting } from '../types.js';
import { timeOf, timesOf, varaText, type Head } from './rpc.js';

interface Voucher { id: Hex; spender: Hex; owner: Hex; expiry: number; held: bigint }

/** Vouchers that still work, and what the expired ones hold. The chain does nothing when a voucher expires: its VARA stays on it until the owner takes it back. */
export async function readVouchers(head: Head): Promise<{ waiting: Waiting[] }> {
  const rows = await head.item('gearVoucher.vouchers').entries();
  const accounts = await head.item('system.account').multi(rows.map(([{ args }]) => args[1]));
  const vouchers = rows.map(([{ args: [spender, id] }, value], index): Voucher => {
    const voucher = value.unwrap();
    return { id: id!.toHex(), spender: spender!.toHex(), owner: voucher.get('owner').toHex(), expiry: voucher.get('expiry').toNumber(), held: accounts[index]!.get('data').get('free').toBigInt() };
  });
  const active = vouchers.filter(({ expiry }) => expiry > head.block).map(({ id, spender, owner, expiry, held }): Waiting => ({
    key: 'voucher:' + id, kind: 'voucher', state: 'Active', title: `A voucher still holds ${varaText(held)}`, who: owner, other: spender, value: String(held),
    since_block: null, since_ts: null, until_block: expiry, until_ts: timeOf(head, expiry), action: 'Its owner can extend it', href: '/address/' + owner, facts: { voucher: id },
  }));

  const owners = new Map<Hex, Voucher[]>();
  for (const voucher of vouchers.sort((a, b) => a.expiry - b.expiry)) {
    if (voucher.expiry > head.block || !voucher.held) continue;
    if (!owners.has(voucher.owner)) owners.set(voucher.owner, []);
    owners.get(voucher.owner)!.push(voucher);
  }
  const times = await timesOf([...owners.values()].map((expired) => expired[0]!.expiry));
  const expired = [...owners].map(([owner, list]): Waiting => {
    const { id, spender, expiry } = list[0]!, sum = list.reduce((total, { held }) => total + held, 0n), many = list.length > 1;
    return {
      key: 'voucher:' + owner, kind: 'voucher', state: 'Expired, still funded', who: owner, other: many ? null : spender, value: String(sum),
      title: many ? `${list.length} expired vouchers still hold ${varaText(sum)}` : `An expired voucher still holds ${varaText(sum)}`,
      since_block: expiry, since_ts: times.get(expiry)!, until_block: null, until_ts: null,
      action: `The owner can take it back by revoking ${many ? 'each' : 'the'} voucher`, href: '/address/' + owner, facts: many ? { vouchers: list.length } : { vouchers: 1, voucher: id },
    };
  });
  return { waiting: [...active, ...expired] };
}
