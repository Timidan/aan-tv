import type Database from 'better-sqlite3';

import { ZERO } from '../decode.js';
import { labelsIn } from '../names.js';
import type { Waiting } from '../types.js';
import { firstBlocks, timeOf, timesOf, uint, varaText, type Head, type Value } from './rpc.js';

/** Messages from programs that their reader has not answered or claimed. Their times are in the chain's count of blocks it ran programs in, which falls behind the block number over the years. */
export async function readMailbox(head: Head, last: { waiting: Waiting[] } | null, db: Database.Database): Promise<{ waiting: Waiting[] }> {
  const count = head.item('gear.blockNumber'), lag = head.block - (await count()).toNumber();
  const messages = (await head.item('gearMessenger.mailbox').entries()).filter(([{ args }]) => args[0]!.toHex() !== ZERO).map(([, entry]) => {
    const [message, kept] = entry.unwrap() as unknown as [Value, Value];
    return { id: message.get('id').toHex(), source: message.get('source').toHex(), reader: message.get('destination').toHex(), value: message.get('value').toBigInt(), start: kept.get('start').toNumber(), until: kept.get('finish').toNumber() + lag };
  });
  const since = new Map(last?.waiting.map(({ key, since_block }) => [key, since_block!])), fresh = messages.filter(({ id }) => !since.has('mailbox:' + id));
  (await firstBlocks(fresh.map(({ start }) => ({ key: count.key(), before: start - 1, by: start + lag, holds: (raw) => uint(raw) >= start })))).forEach((block, index) => since.set('mailbox:' + fresh[index]!.id, block));
  const times = await timesOf(messages.map(({ id }) => since.get('mailbox:' + id)!));

  const labelOf = labelsIn(db), readers = [...new Set(messages.map(({ reader }) => reader))], accounts = await head.item('system.account').multi(readers);
  // Nobody can send from an account that does not exist, and this one never has.
  const unused = new Set(readers.filter((_, at) => { const account = accounts[at]!; return !account.get('nonce').toNumber() && !account.get('providers').toNumber() && !account.get('data').get('free').toBigInt(); }));
  const indexed = db.prepare('SELECT 1 FROM messages WHERE id = ?').pluck();
  return {
    waiting: messages.map(({ id, source, reader, value, until }): Waiting => ({
      key: 'mailbox:' + id, kind: 'mailbox', state: 'Unread', who: reader, other: source, value: String(value),
      title: `${labelOf(source) ?? 'A program'} left ${unused.has(reader) ? '' : 'this wallet '}a message${value ? ` with ${varaText(value)}` : ''}${unused.has(reader) ? ' for an address that was never used' : ''}`,
      since_block: since.get('mailbox:' + id)!, since_ts: times.get(since.get('mailbox:' + id)!)!, until_block: until, until_ts: timeOf(head, until),
      action: (unused.has(reader) ? 'The address has never been used and holds no VARA, so it cannot answer today' : `The reader can reply to it or ${value ? 'claim the VARA' : 'claim it'}`)
        + `. At the closing block it is removed${value ? ', and the VARA goes to the reader' : ''}`,
      href: indexed.get(id) ? '/message/' + id : '/address/' + reader, facts: { message: id },
    })),
  };
}
