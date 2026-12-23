import { isDeepStrictEqual } from 'node:util';

import { ApiPromise } from '@polkadot/api';

import { varaText } from './state/rpc.js';
import type { Activity, Entry, Hex, LiveProgram, Outcome } from './types.js';

export type Registry = ApiPromise['registry'];

/** One block as the node returns it. */
export interface RawBlock { n: number; hash: Hex; ts: number; extrinsics: Hex[]; events: Hex }

export interface MessageRow {
  id: Hex; idx: number; sender: Hex; recipient: Hex; entry: Entry; parent: Hex | null;
  method: string | null; interface: Hex | null; entry_id: number | null;
  /** All null when the block does not say for certain what the message carried. */
  payload: Buffer | null; payload_size: number | null; value: string | null; gas_limit: string | null; voucher: Hex | null; extrinsic: Hex | null;
}
export interface StepRow { message: Hex; idx: number; kind: 'waited' | 'woken' | 'expired' | 'read'; detail: string | null }
/** What closed a message. Without a `reply` it is a bare dispatch status, which only settles a reply sent by a user:
 *  every other message is settled by the reply it gets. */
export interface EndRow {
  message: Hex; idx: number; outcome: Outcome; reason: string | null;
  reply: { id: Hex; code: string; payload: Hex | null; size: number; value: string } | null;
}
export interface ActivityRow { idx: number; kind: Activity['kind']; title: string; who: Hex | null; other: Hex | null; value: string | null; href: string | null; data: Record<string, unknown> | null }
export interface BlockRows {
  n: number; hash: Hex; ts: number;
  /** Program to program messages in this block. The chain publishes how many, not what they said. */
  hidden: number;
  messages: MessageRow[]; steps: StepRow[]; ends: EndRow[]; activity: ActivityRow[];
  programs: { id: Hex; code_id: Hex | null; status: LiveProgram['status'] }[];
}

/** The parts of a decoded chain value used here; the library types all of them as a bare codec. */
interface Value {
  toHex(): Hex; toString(): string; toU8a(isBare: boolean): Uint8Array;
  type: string; inner: Value; isEmpty: boolean; isNone: boolean; unwrap(): Value; get(key: string): Value;
}
interface Call { section: string; method: string; argsDef: Record<string, unknown>; args: Value[] }
interface EventRecord {
  phase: { isApplyExtrinsic: boolean; asApplyExtrinsic: Value };
  event: { section: string; method: string; data: Value[] & { names: string[] } };
}
interface SentCall { entry: Entry; to: Hex | null; code: Hex | null; payload: Buffer; gas: string; value: string; voucher: Hex | null }

export const EVENT_RECORDS = 'Vec<FrameSystemEventRecord>';
export const ZERO = '0x' + '0'.repeat(64);
const PAYLOAD_LIMIT = 4096;
const TREASURY = '0x' + Buffer.from('modlpy/trsry').toString('hex').padEnd(64, '0');

/** A block can only be read with the metadata of the runtime that produced it. The library exports no registry class,
 *  so this takes one from a client that never connects. */
export function registryFrom(metadata: Hex): Registry {
  const provider = { isConnected: false, hasSubscriptions: false, on: () => () => undefined, send: () => undefined };
  const { registry } = new ApiPromise({ provider: provider as never, noInitWarn: true });
  registry.setMetadata(registry.createType('Metadata', metadata) as never, undefined, undefined, true);
  return registry;
}

const bytes = (hex: Hex) => Buffer.from(hex.slice(2), 'hex');
const cap = (payload: Buffer) => payload.length ? Buffer.from(payload.subarray(0, PAYLOAD_LIMIT)) : null;

/** Words a stranger put on chain: one line, no control or direction characters, at most 200 characters. */
export function plainText(payload: Buffer): string {
  return [...payload.subarray(0, 1000).toString('utf8').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, 200).join('');
}

/** A SCALE string that could be a name, and where it ends. */
function nameAt(payload: Buffer, at: number): [string, number] | null {
  const mode = (payload[at] ?? 3) & 3;
  if (mode > 1 || at + mode >= payload.length) return null;
  const length = mode ? payload.readUInt16LE(at) >> 2 : payload[at]! >> 2, start = at + 1 + mode;
  if (length < 1 || length > 80 || start + length > payload.length) return null;
  const name = payload.toString('latin1', start, start + length);
  return /^[A-Za-z_]\w*$/.test(name) ? [name, start + length] : null;
}

/** What a payload says it calls. Sails writes either two names at the start (one for a constructor), or a header with an
 *  interface id and the position of the call in that interface. */
export function methodOf(payload: Buffer, entry: Entry): Pick<MessageRow, 'method' | 'interface' | 'entry_id'> {
  if (payload.length >= 16 && payload.readUInt32BE(0) === 0x474d0110) {
    // A constructor is in no interface: its header has zeros there.
    return entry === 'init' ? { method: null, interface: null, entry_id: null } : { method: null, interface: '0x' + payload.toString('hex', 4, 12), entry_id: payload.readUInt16LE(12) };
  }
  const first = nameAt(payload, 0), second = first && entry !== 'init' ? nameAt(payload, first[1]) : null;
  const method = entry === 'init' ? first?.[0] : second && `${first![0]}.${second[0]}`;
  return { method: method ?? null, interface: null, entry_id: null };
}

const REASONS: Record<string, string> = {
  RanOutOfGas: 'Ran out of gas',
  MemoryOverflow: 'Ran out of memory',
  StackLimitExceeded: 'Ran out of stack memory',
  BackendError: 'Stopped with an error it could not handle',
  UnreachableInstruction: 'Stopped with an error and gave no reason',
  ProgramExited: 'The program had already ended',
  InitializationFailure: 'The program never finished its setup',
  Uninitialized: 'The program was still being set up',
  ProgramNotCreated: 'Called an address with no program',
  ReinstrumentationFailure: 'The code of the program could not be loaded',
  RemovedFromWaitlist: 'Waited until its gas ran out',
};

/** The reply code is the outcome. For a panic the reply carries the program's own words. */
function outcomeOf(code: Value, payload: Buffer): { outcome: Outcome; reason: string | null; code: string } {
  const path = [code.type], cause = code.inner;
  if (code.type === 'Success') return { outcome: cause.type === 'Manual' ? 'answered' : 'done', reason: null, code: `Success.${cause.type}` };
  if (code.type === 'Error') { path.push(cause.type); if (cause.type !== 'RemovedFromWaitlist') path.push(cause.inner.type); }
  const last = path.at(-1)!;
  const words = last === 'UserspacePanic' && plainText(payload)
    .replace(/^panicked with '(.*)'$/, '$1')
    .replace(/^called `Result::unwrap\(\)` on an `Err` value: /, '')
    .replace(/^.*\bExt\(Execution\((\w+)\)\)$/, '$1');
  return {
    outcome: cause.type === 'UnavailableActor' ? 'not_run' : 'failed',
    reason: words ? 'Stopped with an error: ' + words : REASONS[last] ?? 'Stopped with an error and gave no reason',
    code: path.join('.'),
  };
}

const camel = (name: string) => name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** Every message a call sends, also from inside a batch, a proxy or a multisig. */
function sentBy(call: Call, registry: Registry): SentCall[] {
  const args = new Map(Object.keys(call.argsDef).map((name, index) => [camel(name), call.args[index]!]));
  const sent = (entry: Entry, from: { get(key: string): Value | undefined }, payload: string, to: string | null, code: Hex | null, voucher: Hex | null): SentCall => ({
    entry, code, voucher, to: to && from.get(to)!.toHex(), payload: Buffer.from(from.get(payload)!.toU8a(true)),
    gas: from.get('gasLimit')!.toString(), value: from.get('value')!.toString(),
  });
  switch (`${call.section}.${call.method}`) {
    case 'gear.sendMessage': return [sent('handle', args, 'payload', 'destination', null, null)];
    case 'gear.sendReply': return [sent('reply', args, 'payload', 'replyToId', null, null)];
    case 'gear.createProgram': return [sent('init', args, 'initPayload', null, args.get('codeId')!.toHex(), null)];
    case 'gear.uploadProgram': return [sent('init', args, 'initPayload', null, registry.hash(args.get('code')!.toU8a(true)).toHex(), null)];
    case 'gearVoucher.call': {
      const { type, inner } = args.get('call')!, voucher = args.get('voucherId')!.toHex();
      if (type === 'SendMessage') return [sent('handle', inner, 'payload', 'destination', null, voucher)];
      if (type === 'SendReply') return [sent('reply', inner, 'payload', 'replyToId', null, voucher)];
    }
  }
  return call.args.flatMap((arg) => (Array.isArray(arg) ? arg : [arg]) as unknown as Call[]).filter((arg) => arg.argsDef).flatMap((inner) => sentBy(inner, registry));
}

/** The id of a message a program sends hashes the id of the message it was running, so its cause can be proved. The search
 *  goes through calls between programs and the replies to them, which the chain does not publish. */
function parentsOf(orphans: Set<Hex>, roots: Map<Hex, Hex>, hash: (...parts: (string | Buffer)[]) => Hex): Map<Hex, Hex> {
  const found = new Map<Hex, Hex>(), left = new Set(orphans);
  let level = [...roots], budget = 200_000; // hashes, about half a second
  for (const width of [1024, 24, 8]) { // one run sends at most 1,024 messages
    const next: [Hex, Hex][] = [];
    for (const [id, root] of level) for (let index = 0; index < width && left.size && budget > 0; index++) {
      budget -= 1;
      const place = Buffer.alloc(4);
      place.writeUInt32LE(index);
      const child = hash('outgoing', bytes(id), place);
      if (left.delete(child)) found.set(child, root);
      else if (index < 24 && width > 8 && budget > 0) { budget -= 1; next.push([child, root], [hash('reply', bytes(child)), root]); }
    }
    level = next;
  }
  return found;
}

/** Decodes what the runtime wrote, whole or not at all: where the library cannot read bytes it fills in zeros or leaves them out, and says nothing. */
export function decoded<T>(registry: Registry, type: string, raw: Hex): T {
  const value = registry.createType(type, raw);
  if (value.toHex() !== raw) throw new Error('Its data does not match the runtime it was read with');
  return value as T;
}

export function decodeBlock(raw: RawBlock, registry: Registry): BlockRows {
  const records = decoded<EventRecord[]>(registry, EVENT_RECORDS, raw.events);
  // Every extrinsic leaves one result, in order, and no block is without one.
  const results = records.filter(({ event }) => event.section === 'system' && (event.method === 'ExtrinsicSuccess' || event.method === 'ExtrinsicFailed'));
  if (!results.length || results.length !== raw.extrinsics.length || results.some(({ phase }, index) => !phase.isApplyExtrinsic || Number(phase.asApplyExtrinsic.toString()) !== index)) throw new Error('Its events do not match its extrinsics');
  const hash = (...parts: (string | Buffer)[]) => registry.hash(Buffer.concat(parts.map((part) => Buffer.from(part as string)))).toHex();
  const rows: BlockRows = { n: raw.n, hash: raw.hash, ts: raw.ts, hidden: 0, messages: [], steps: [], ends: [], activity: [], programs: [] };
  const { messages, steps, ends, activity, programs } = rows;

  const read = new Map<number, { hash: Hex; signer: Hex | null; sent: SentCall[] }>();
  const extrinsic = (index: number) => {
    let known = read.get(index);
    if (!known) {
      const hex = raw.extrinsics[index]!, own = bytes(hex);
      if ('0x' + own.toString('hex') !== hex) throw new Error('One of its extrinsics is not whole');
      known = { hash: hash(own), signer: null, sent: [] };
      // A stranger wrote these bytes, and the chain takes some the library cannot read or writes otherwise: then what the call said stays unknown.
      try {
        const { method, isSigned, signer } = decoded<{ method: Call; isSigned: boolean; signer: Value }>(registry, 'Extrinsic', hex);
        known = { hash: known.hash, signer: isSigned ? signer.inner.toHex() : null, sent: sentBy(method, registry) };
      } catch { /* the events still say what happened */ }
      read.set(index, known);
    }
    return known;
  };

  const roots = new Map<Hex, Hex>(); // everything that ran here, and the user message behind it
  const automatic = new Map<Hex, Hex>(); // the chain's own messages: replies to what left a mailbox, signals about what failed
  const statuses: { id: Hex; type: string; idx: number }[] = [];
  const called = new Map<string, { at: number; message: MessageRow; program: BlockRows['programs'][number] }[]>(); // the messages one extrinsic sent to one target
  const act = (row: Partial<ActivityRow> & Pick<ActivityRow, 'idx' | 'kind' | 'title'>) => activity.push({ who: null, other: null, value: null, href: null, data: null, ...row });

  records.forEach(({ phase, event }, idx) => {
    const get = (name: string) => event.data[event.data.names.indexOf(name)]!;
    const at = phase.isApplyExtrinsic ? Number(phase.asApplyExtrinsic.toString()) : null;
    /** What an account received or paid in the same extrinsic. */
    const moved = (side: 'from' | 'to', account: Hex) => records.find((record) => record.event.section === 'balances' && record.event.method === 'Transfer'
      && record.phase.isApplyExtrinsic === phase.isApplyExtrinsic && (at === null || Number(record.phase.asApplyExtrinsic.toString()) === at)
      && record.event.data[record.event.data.names.indexOf(side)]!.toHex() === account)?.event.data;
    switch (`${event.section}.${event.method}`) {
      case 'gear.MessageQueued': {
        const id = get('id').toHex(), recipient = get('destination').toHex(), entry = get('entry').type.toLowerCase() as Entry;
        const parent = entry === 'reply' ? get('entry').inner.toHex() : null;
        const message: MessageRow = {
          id, idx, sender: get('source').toHex(), recipient, entry, parent, method: null, interface: null, entry_id: null, extrinsic: at === null ? null : extrinsic(at).hash,
          payload: null, payload_size: null, value: null, gas_limit: null, voucher: null,
        };
        const program: BlockRows['programs'][number] = { id: recipient, code_id: null, status: 'active' };
        messages.push(message);
        roots.set(id, id);
        if (entry === 'init') programs.push(program);
        // A message sent by an enacted vote has no extrinsic, so what it carried is not in the block.
        if (at !== null) {
          const key = [at, entry, entry === 'init' ? '' : parent ?? recipient].join();
          if (!called.has(key)) called.set(key, []);
          called.get(key)!.push({ at, message, program });
        }
        break;
      }
      case 'gear.UserMessageSent': {
        const message = get('message'), details = message.get('details');
        const id = message.get('id').toHex(), payload = Buffer.from(message.get('payload').toU8a(true)), value = message.get('value').toString();
        if (!details.isNone) {
          const end = outcomeOf(details.unwrap().get('code'), payload);
          const to = details.unwrap().get('to').toHex();
          if (end.reason) automatic.set(hash('signal', bytes(to)), to);
          ends.push({ message: to, idx, outcome: end.outcome, reason: end.reason, reply: { id, code: end.code, payload: payload.length ? '0x' + payload.toString('hex', 0, PAYLOAD_LIMIT) : null, size: payload.length, value } });
          break;
        }
        const recipient = message.get('destination').toHex(), entry = recipient === ZERO ? 'event' : 'sent';
        messages.push({
          id, idx, sender: message.get('source').toHex(), recipient, entry, parent: null, ...methodOf(payload, entry),
          payload: cap(payload), payload_size: payload.length, value, gas_limit: null, voucher: null, extrinsic: null,
        });
        break;
      }
      case 'gear.MessageWaited': {
        const id = get('id').toHex(), origin = get('origin');
        rows.hidden -= 1;
        roots.set(id, origin.isNone ? id : origin.unwrap().inner.toHex());
        if (origin.isNone) steps.push({ message: id, idx, kind: 'waited', detail: null });
        break;
      }
      case 'gear.MessageWoken': {
        const id = get('id').toHex();
        if (!roots.has(id)) roots.set(id, id);
        if (roots.get(id) === id) steps.push({ message: id, idx, kind: 'woken', detail: null });
        break;
      }
      case 'gear.UserMessageRead': {
        const id = get('id').toHex(), reason = get('reason');
        automatic.set(hash('reply', bytes(id)), id);
        steps.push({ message: id, idx, kind: reason.type === 'System' ? 'expired' : 'read', detail: reason.inner.type === 'MessageReplied' ? 'Answered' : null });
        break;
      }
      case 'gear.MessagesDispatched': {
        const all = [...get('statuses') as unknown as Map<Value, Value>];
        rows.hidden += Number(get('total').toString()) - all.length;
        for (const [id, status] of all) statuses.push({ id: id.toHex(), type: status.type, idx });
        break;
      }
      case 'gear.ProgramChanged': {
        const id = get('id').toHex(), href = '/address/' + id;
        const status = { ProgramSet: 'active', Inactive: 'exited', Terminated: 'terminated' }[get('change').type] as LiveProgram['status'] | undefined;
        if (!status) break;
        programs.push({ id, code_id: null, status });
        if (status === 'active') act({ idx, kind: 'program_created', title: 'A new program was created', other: id, href });
        else act({ idx, kind: 'program_ended', title: status === 'exited' ? 'A program ended itself' : 'A program ended because its setup failed', who: id, href });
        break;
      }
      case 'gear.CodeChanged':
        act({ idx, kind: 'code_uploaded', title: 'New program code was uploaded', who: at === null ? null : extrinsic(at).signer, data: { code_id: get('id').toHex() } });
        break;
      case 'gearVoucher.VoucherIssued':
      case 'gearVoucher.VoucherRevoked': {
        const voucher = get('voucherId').toHex(), issued = event.method === 'VoucherIssued';
        const paid = moved(issued ? 'to' : 'from', voucher), value = paid ? paid[2]!.toString() : issued ? null : '0'; // an empty voucher moves nothing when it is taken back
        act({
          idx, kind: 'voucher', value, other: get('spender').toHex(), data: { voucher_id: voucher },
          who: issued ? get('owner').toHex() : at === null ? null : extrinsic(at).signer,
          title: value === null ? 'A voucher was issued' : issued ? `A voucher of ${varaText(BigInt(value))} was issued` : `A voucher was taken back with ${varaText(BigInt(value))} left in it`,
        });
        break;
      }
      case 'gearEthBridge.MessageQueued': {
        const message = get('message'), payload = Buffer.from(message.get('payload').toU8a(true)), nonce = Number(BigInt(message.get('nonce').toString()));
        // Anybody can queue anything that looks like a transfer. The bridge reading, which asks Ethereum, says which ones are.
        act({
          idx, kind: 'bridge', title: `Message ${nonce} left for Ethereum`, href: '/bridge/' + nonce, who: message.get('source').toHex(),
          data: { nonce, source: message.get('source').toHex(), destination: message.get('destination').toHex(), payload: '0x' + payload.toString('hex'), hash: event.data[1]!.toHex() },
        });
        break;
      }
      case 'referenda.Submitted':
      case 'referenda.Confirmed':
      case 'referenda.Rejected':
      case 'referenda.TimedOut':
      case 'referenda.Cancelled':
      case 'referenda.Killed': {
        const index = get('index').toString();
        const word = { Submitted: 'was asked for', Confirmed: 'passed', Rejected: 'did not pass', TimedOut: 'was dropped' }[event.method] ?? 'was cancelled';
        act({ idx, kind: 'referendum', title: `Vote ${index} ${word}`, href: '/referenda/' + index, who: event.method === 'Submitted' && at !== null ? extrinsic(at).signer : null });
        break;
      }
      case 'treasury.Awarded':
        act({ idx, kind: 'treasury', title: `The treasury paid ${varaText(BigInt(get('award').toString()))}`, who: get('account').toHex(), value: get('award').toString(), href: '/treasury' });
        break;
      case 'treasury.Paid': {
        const paid = moved('from', TREASURY);
        if (paid) act({ idx, kind: 'treasury', title: `The treasury paid ${varaText(BigInt(paid[2]!.toString()))}`, who: paid[1]!.toHex(), value: paid[2]!.toString(), href: '/treasury' });
        break;
      }
      case 'staking.EraPaid':
        act({ idx, kind: 'staking', title: `A new staking period began, era ${Number(get('eraIndex').toString()) + 1}`, href: '/staking' });
        break;
      case 'system.CodeUpdated':
        act({ idx, kind: 'runtime', title: 'The network was upgraded' });
    }
  });

  // A call inside a batch can fail and leave no message, so a message belongs to a call only when none of the calls to its target failed, or when they are all alike.
  for (const group of called.values()) {
    const { at, message: { entry, parent, recipient } } = group[0]!;
    const calls = extrinsic(at).sent.filter((call) => call.entry === entry && (call.to === null || call.to === (parent ?? recipient)));
    if (calls.length !== group.length && !(calls.length > group.length && calls.every((call) => isDeepStrictEqual(call, calls[0])))) continue;
    group.forEach(({ message, program }, index) => {
      const { payload, value, gas, voucher, code } = calls[index]!;
      Object.assign(message, methodOf(payload, entry), { payload: cap(payload), payload_size: payload.length, value, gas_limit: gas, voucher });
      program.code_id = code;
    });
  }

  const replied = new Set(ends.map((end) => end.message)), queued = new Map(messages.map((message) => [message.id, message]));
  for (const { id, type, idx } of statuses) {
    if (!roots.has(id)) roots.set(id, automatic.get(id) ?? id);
    // Handle and init messages are settled by their reply. An automatic reply was never sent by anybody.
    const entry = queued.get(id)?.entry;
    if (entry === 'reply' || (!entry && !replied.has(id) && !automatic.has(id))) {
      ends.push({ message: id, idx, outcome: type === 'Success' ? 'done' : type === 'Failed' ? 'failed' : 'not_run', reason: type === 'Success' ? null : 'Stopped with an error and gave no reason', reply: null });
    }
  }
  const orphans = messages.filter((message) => message.entry === 'sent' || message.entry === 'event');
  const parents = parentsOf(new Set(orphans.map((message) => message.id)), roots, hash);
  for (const message of orphans) message.parent = parents.get(message.id) ?? null;
  for (const row of activity) if (row.kind === 'program_created') row.who = messages.find((message) => message.entry === 'init' && message.recipient === row.other)?.sender ?? null;
  return rows;
}
