import type Database from 'better-sqlite3';

import { decoded, EVENT_RECORDS } from '../decode.js';
import { nextRev } from '../store.js';
import type { BridgeTransfer, Hex, Waiting } from '../types.js';
import { amountText, archive, connect, ethereum, firstBlocks, grouped, hashOf, once, stateAt, timesOf, uint, type Head, type Value } from './rpc.js';

/** The bridge moved to new contracts once. The chain names the one it speaks to since a block; before that it was this one. */
const FIRST_CONTRACT = '0x8e01fbf136ca97627ca241db9eff1dfe3f2195f6', NAMED_SINCE = 37_641_055;
/** The token contracts, newest first. Anybody can queue a message to any address, so only these are believed about what a message means. */
export const TOKEN_MANAGERS = ['0x53654aec4171a888d131b5acab06881cb8f04b9d', '0x16fcff97822fcf3345fa76d29c229b11c49eae12'] as const;
const EVENTS = '0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7'; // System.Events

const PROCESS = '0x93eb47e9'; // processMessage(uint256,uint256,uint256,(uint256,bytes32,address,bytes),bytes32[])
const IS_PROCESSED = '0xbfe7edd7', ROOT_OF = '0x0aab8ba5', NEWEST_ROOT = '0xa912fd25', PAUSED = '0x5c975abb', STOPPED = '0xfddd4837';
const MAX_DISTANCE = '0x50b0952b'; // MAX_BLOCK_DISTANCE(): how many blocks past its newest root a contract takes the next one
const IS_SOURCE = '0x4e689539', TOKEN_TYPE = '0x93272baf', SYMBOL = '0x95d89b41', DECIMALS = '0x313ce567', BALANCE_OF = '0x70a08231';
/** Only the chain itself sends from these accounts: they give the orders of an approved vote or of the pauser to the bridge's contracts. */
const CHAIN = '0x' + Buffer.from('modlpy/gethb').toString('hex'), PAUSE = '01';
const FROM_ETHEREUM = 1n; // token type of a token the contract holds and pays out; the other kind it mints

/** What stays known about a transfer between readings. The message itself is kept until a final Ethereum block holds its delivery, `end` is the last block of its queue. */
interface Known { transfer: BridgeTransfer; queue: number; end?: number; message: { source: Hex; payload: Hex } | null }
export interface BridgeReading { items: Known[]; eth_root_block: number; paused: boolean; paused_on_ethereum: boolean; waiting: Waiting[] }
type Call = (to: Hex, data: string, block?: 'latest' | 'finalized') => Promise<Hex>;

const word = (value: number | bigint | string) => (typeof value === 'string' ? value.slice(2) : value.toString(16)).padStart(64, '0');
const lastAddress = (raw: Hex) => '0x' + raw.slice(-40);
/** The number was there before the first message, so without one the node did not answer. */
function queueOf(raw: Hex | null): number {
  if (!raw) throw new Error('The archive node has no bridge queue for a block');
  return Number(uint(raw));
}

/** A transfer is always sender, receiver, token, amount. The token has to be one the bridge's own contract lists, in a block of Ethereum that is final: what it says is kept. */
async function readTransfer(latest: Call, source: Hex, destination: Hex, payload: Hex): Promise<Pick<BridgeTransfer, 'from' | 'receiver' | 'token' | 'token_contract' | 'amount' | 'decimals'>> {
  const token = '0x' + payload.slice(106, 146), call: Call = (to, data) => latest(to, data, 'finalized');
  const known = payload.length === 210 && (TOKEN_MANAGERS as readonly Hex[]).includes(destination)
    && BigInt(await call(destination, IS_SOURCE + word(source))) && BigInt(await call(destination, TOKEN_TYPE + word(token)));
  if (!known) return { from: source, receiver: null, token: null, token_contract: null, amount: null, decimals: null };
  const [symbol, decimals] = await Promise.all([call(token, SYMBOL), call(token, DECIMALS)]), text = Buffer.from(symbol.slice(2), 'hex');
  return {
    from: payload.slice(0, 66), receiver: '0x' + payload.slice(66, 106), token_contract: token, amount: String(BigInt('0x' + payload.slice(146))),
    token: text.toString('utf8', 64, 64 + text.readUInt32BE(60)), decimals: Number(decimals),
  };
}

/** Finds the messages with these numbers, every one of them: the block each was queued in, and what that block's own runtime says it held. */
async function findMessages(head: Head, call: Call, nonces: number[], stored: Known[]): Promise<Known[]> {
  const [counter, queues, binding] = ['messageNonce', 'queueId', 'destinationBinding'].map((name) => head.item('gearEthBridge.' + name).key()) as [Hex, Hex, Hex];
  // One block can queue several, so a message can be in the block of the one before it.
  const after = (nonce: number) => Math.max(0, ...stored.filter(({ transfer }) => transfer.nonce < nonce).map(({ transfer }) => transfer.block - 1));
  const blocks = [...new Set(await firstBlocks(nonces.map((nonce) => ({ key: counter, before: after(nonce), by: head.block, holds: (raw) => uint(raw) > BigInt(nonce) }))))];
  const times = await timesOf(blocks), states = await stateAt(blocks.flatMap((block) => [EVENTS, queues, binding].map((key) => ({ block, key }))));
  const chain = await connect(archive);
  const wanted = new Set(nonces), found = (await Promise.all(blocks.map(async (block, index) => {
    const [events, queue, bound] = states.slice(3 * index) as [Hex | null, Hex | null, Hex | null];
    if (!bound && block >= NAMED_SINCE) throw new Error('The archive node has no bridge contract for block ' + block);
    if (!events) throw new Error('The archive node has no events for block ' + block);
    const { registry } = await chain.getBlockRegistry(Buffer.from((await hashOf(block)).slice(2), 'hex'));
    const records = decoded<{ event: { section: string; method: string; data: [Value, Value] } }[]>(registry, EVENT_RECORDS, events);
    return Promise.all(records.filter(({ event }) => event.section === 'gearEthBridge' && event.method === 'MessageQueued' && wanted.has(Number(event.data[0].get('nonce').toString()))).map(async ({ event: { data: [message, hash] } }): Promise<Known> => {
      const source = message.get('source').toHex(), destination = message.get('destination').toHex(), payload = message.get('payload').toHex();
      return {
        queue: queueOf(queue), message: { source, payload },
        transfer: {
          nonce: Number(message.get('nonce').toString()), block, ts: times.get(block)!, destination, hash: hash.toHex(), ...await readTransfer(call, source, destination, payload),
          state: 'unknown', root_block: null, contract: bound ? lastAddress(bound) : FIRST_CONTRACT, replaced: false, final: false, note: null, delivery: null,
        },
      };
    }));
  }))).flat();
  if (found.length !== nonces.length || new Set(found.map(({ transfer }) => transfer.nonce)).size !== nonces.length) throw new Error(`Of ${nonces.length} new bridge messages, ${found.length} were found`);
  return found;
}

/** The call that delivers a message, with the proof that Vara had queued it by `rootBlock`. */
async function deliveryOf({ nonce, destination, hash, contract, root_block }: BridgeTransfer, { source, payload }: { source: Hex; payload: Hex }, call: Call): Promise<Hex | null> {
  const proof = await archive.send<{ root: Hex; proof: Hex[]; number_of_leaves: number; leaf_index: number }>('gearEthBridge_merkleProof', [hash, await hashOf(root_block!)]);
  if (proof.root !== await call(contract, ROOT_OF + word(root_block!))) return null;
  const bytes = payload.slice(2);
  const message = word(nonce) + word(source) + word(destination) + word(128) + word(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, '0');
  return PROCESS + word(root_block!) + word(proof.number_of_leaves) + word(proof.leaf_index) + word(160) + word(160 + message.length / 2) + message + word(proof.proof.length) + proof.proof.map(word).join('');
}

/** Would Ethereum accept this call from anybody right now? Nothing is sent. */
async function wouldSucceed(to: Hex, data: Hex): Promise<boolean> {
  try {
    await ethereum.send('eth_call', [{ to, data, from: '0x000000000000000000000000000000000000dEaD' }, 'latest']);
    return true;
  } catch (error) {
    if (/revert/i.test((error as Error).message)) return false;
    throw error;
  }
}

/** The contract an open message orders to pause, once it is delivered. */
const pauses = ({ message }: Known) => message?.source.startsWith(CHAIN) && message.payload.length === 44 && message.payload.slice(2, 4) === PAUSE ? '0x' + message.payload.slice(4) : null;

/** What stands in the way of one open message, or what it is when it is an order and not a transfer. */
async function noteOn(item: Known, orders: Known[], call: Call): Promise<string | null> {
  const { state, contract, destination, token, token_contract, amount, decimals } = item.transfer, target = pauses(item);
  if (target) return `An order to pause ${target === contract ? 'the contract that takes these messages' : 'a contract of the bridge'} on Ethereum, ${target}`;
  const notes: string[] = [];
  if (state === 'unknown' && token_contract && BigInt(await call(destination, TOKEN_TYPE + word(token_contract))) === FROM_ETHEREUM) {
    const held = BigInt(await call(token_contract, BALANCE_OF + word(destination)));
    if (held < BigInt(amount!)) notes.push(`The contract that pays it out holds ${amountText(held, decimals!, token!)}, less than the ${amountText(BigInt(amount!), decimals!, token!)} it owes, so a delivery fails until it holds enough`);
  }
  const stops = orders.filter((order) => order.transfer.contract === contract && [contract, destination, token_contract].includes(pauses(order))).length;
  if (stops) notes.push(`${stops > 1 ? `${stops} orders` : 'An order'} to pause the contracts this needs ${stops > 1 ? 'are' : 'is'} waiting. Once ${stops > 1 ? 'one of them' : 'it'} is delivered, this can no longer arrive`);
  return notes.join('. ') || null;
}

/** The index only sees that a message left. Here it is known which ones are transfers, and whose. */
export function nameTransfers(db: Database.Database, { items }: BridgeReading): void {
  const known = new Map(items.map(({ transfer }) => [transfer.hash, transfer]));
  for (const { block, idx, hash } of db.prepare("SELECT block, idx, data ->> 'hash' AS hash FROM activity WHERE kind = 'bridge' AND title LIKE 'Message %'").all() as { block: number; idx: number; hash: Hex }[]) {
    const transfer = known.get(hash);
    if (transfer?.token) db.prepare('UPDATE activity SET rev = ?, title = ?, who = ? WHERE block = ? AND idx = ?').run(nextRev(db), `Transfer ${transfer.nonce} left for Ethereum`, transfer.from, block, idx);
  }
}

export async function readBridge(head: Head, last: BridgeReading | null): Promise<BridgeReading> {
  const call: Call = once((to: Hex, data: string, block: string = 'latest') => ethereum.send<Hex>('eth_call', [{ to, data }, block]));
  const contract = lastAddress((await head.item('gearEthBridge.destinationBinding')()).toHex()), queues = head.item('gearEthBridge.queueId');
  const items = last?.items ?? [], stored = new Set(items.map(({ transfer }) => transfer.nonce));
  const count = Number((await head.item('gearEthBridge.messageNonce')()).toString());
  const missing = Array.from({ length: count }, (_, nonce) => nonce).filter((nonce) => !stored.has(nonce));
  if (missing.length) items.push(...await findMessages(head, call, missing, items));
  items.sort((a, b) => b.transfer.nonce - a.transfer.nonce);
  for (const { transfer } of items) transfer.replaced = transfer.contract !== contract;

  const looked = items.filter(({ message }) => message);
  await Promise.all(looked.map(async (item) => {
    const { transfer } = item, asked = IS_PROCESSED + word(transfer.nonce), delivered = BigInt(await call(transfer.contract, asked));
    transfer.state = delivered ? 'delivered' : 'unknown';
    if (delivered) {
      transfer.delivery = transfer.note = null;
      transfer.final = BigInt(await call(transfer.contract, asked, 'finalized')) !== 0n; // until then Ethereum can still undo it, so it is looked at again
    }
    // The bridge can have listed its token too late for the reading that found it.
    if (!transfer.token) Object.assign(transfer, await readTransfer(call, item.message!.source, transfer.destination, item.message!.payload));
    if (transfer.final) item.message = null;
  }));
  const open = looked.filter(({ transfer }) => transfer.state !== 'delivered');

  // A root covers every message that was in the queue by its block. The bridge posts them for the block of a message, the block after it, the last block of a queue, or the newest.
  const queue = (await queues()).toNumber(), closed = open.filter((item) => item.transfer.root_block === null && item.end === undefined && item.queue < queue);
  const ends = await firstBlocks(closed.map((item) => ({ key: queues.key(), before: item.transfer.block, by: head.block, holds: (raw) => queueOf(raw) > item.queue })));
  closed.forEach((item, index) => { item.end = ends[index]! - 1; });
  await Promise.all(looked.filter(({ transfer }) => transfer.root_block === null).map(async ({ transfer, queue, end }) => {
    const top = Number(await call(transfer.contract, NEWEST_ROOT)), topQueue = top < transfer.block ? null : queueOf((await stateAt([{ block: top, key: queues.key() }]))[0]!);
    const sent = items.filter((item) => item.queue === queue).flatMap((item) => [item.transfer.block, item.transfer.block + 1]);
    const places = [...new Set([...sent, end ?? 0, topQueue === queue ? top : 0])].filter((block) => block >= transfer.block && block <= top).sort((a, b) => a - b);
    const found = await Promise.all(places.map((block) => call(transfer.contract, ROOT_OF + word(block))));
    transfer.root_block = places[found.findIndex((root) => BigInt(root))] ?? null;
    if (transfer.state !== 'delivered') transfer.state = transfer.block > top ? 'needs_root' : 'unknown';
  }));
  const { timestamp } = await ethereum.send<{ timestamp: Hex }>('eth_getBlockByNumber', ['latest', false]), simulated_at = Number(timestamp) * 1_000; // the block the deliveries are tested at, or one before it
  await Promise.all(open.filter(({ transfer }) => transfer.root_block !== null).map(async ({ transfer, message }) => {
    const data = transfer.delivery?.data ?? await deliveryOf(transfer, message!, call);
    if (!data) transfer.root_block = null; // Ethereum no longer holds that root: it is looked for again
    transfer.delivery = data && await wouldSucceed(transfer.contract, data) ? { to: transfer.contract, data, simulated_at } : null;
    transfer.state = transfer.delivery ? 'ready' : 'unknown';
  }));
  const orders = open.filter(pauses);
  for (const item of open) item.transfer.note = await noteOn(item, orders, call);

  const flags = await Promise.all([call(contract, PAUSED), call(contract, STOPPED), call(TOKEN_MANAGERS[0], PAUSED)]);
  const paused = (await head.item('gearEthBridge.paused')()).toJSON() === true, paused_on_ethereum = flags.some((flag) => BigInt(flag));
  return { items, eth_root_block: Number(await call(contract, NEWEST_ROOT)), paused, paused_on_ethereum, waiting: await waitingOf(open, call) };
}

/** One row for everything a sender has waiting in the same state. */
async function waitingOf(open: Known[], call: Call): Promise<Waiting[]> {
  const groups = new Map<string, Known[]>(); // oldest first inside each
  for (const item of open) {
    const { from, contract, state, token_contract } = item.transfer, id = [from, contract, state, token_contract, pauses(item) !== null].join();
    groups.set(id, [item, ...groups.get(id) ?? []]);
  }
  return Promise.all([...groups.values()].map(async (items): Promise<Waiting> => {
    const group = items.map(({ transfer }) => transfer), first = group[0]!, { from, state, contract, replaced, token, token_contract, decimals, note } = first, many = group.length > 1;
    const sum = group.reduce((total, { amount }) => total + BigInt(amount ?? 0), 0n), what = token && amountText(sum, decimals!, token), order = pauses(items[0]!);
    const left = (many ? `${group.length} ${token ? `transfers, ${what} in all,` : 'messages'}` : what ?? 'A message') + ' left for Ethereum', them = many ? 'them' : 'it';
    const facts: Waiting['facts'] = {
      nonces: group.map(({ nonce }) => nonce).join(', '), receiver: new Set(group.map(({ receiver }) => receiver)).size > 1 ? null : first.receiver, contract, token_contract,
    };
    const earlier = replaced ? ', to the contract the bridge used before' : '';
    const listed = token_contract && BigInt(await call(TOKEN_MANAGERS[0], TOKEN_TYPE + word(token_contract)));
    // A contract takes a proof only so many blocks past its last one, so an old message can need a row of them.
    const block = group.at(-1)!.block, [top, reach] = (await Promise.all([call(contract, NEWEST_ROOT), call(contract, MAX_DISTANCE)])).map(Number) as [number, number], proofs = Math.ceil((block - top) / reach);
    return {
      key: 'bridge:' + first.nonce, kind: 'bridge', who: from, other: null, value: token === 'WVARA' ? String(sum) : null,
      since_block: first.block, since_ts: first.ts, until_block: null, until_ts: null, href: many ? '/address/' + from : '/bridge/' + first.nonce, facts,
      ...state === 'ready' ? {
        state: 'Ready to deliver', title: `${left} and nobody has delivered ${them}`,
        action: `Anyone can deliver ${them} with one transaction ${many ? 'each ' : ''}on Ethereum${earlier}${listed || !token ? '' : `. The ${token} it pays is not one the bridge takes today`}${note ? '. ' + note : ''}`,
      } : state === 'needs_root' ? {
        state: 'Waiting for proof',
        title: order ? `${many ? `${group.length} orders` : 'An order'} to pause the ${replaced ? 'old ' : ''}bridge ${many ? 'are' : 'is'} waiting to be proved on Ethereum` : `${left} and ${many ? 'are' : 'is'} waiting to be proved there`,
        action: `A relayer has to post a proof of Vara block ${grouped(block)} or later on Ethereum${earlier}`
          + (proofs > 1 ? `. One proof reaches at most ${grouped(reach)} blocks past the last, so it takes ${proofs} in a row` : ''),
      } : { state: 'Not delivered', title: `${left} and ${many ? 'have' : 'has'} not arrived`, action: note },
    };
  }));
}
