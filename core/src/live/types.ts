/** Wire shapes of /v1/live. The web app keeps a copy in sample-ui/app/src/lib/live-types.ts: change both together.
 *  Amounts are decimal strings in planck (12 decimals). Times are Unix milliseconds. Ids are 0x-prefixed, 32 bytes. */
export type Hex = string;

/** What the chain says happened. `queued` and `waiting` are never a success. */
export type Outcome =
  | 'answered' // ran and replied
  | 'done' // ran, sent no reply of its own
  | 'failed' // ran and stopped with an error
  | 'not_run' // the target could not run it
  | 'waiting' // paused by the program
  | 'queued' // nothing after the queue event yet
  | 'sent'; // a message out of a program: it has no outcome of its own

/** Who a message goes between. `event` is a program's own published event (sent to the zero address). */
export type Entry = 'init' | 'handle' | 'reply' | 'sent' | 'event';

export interface LiveMessage {
  /** Rises on every insert and every change, so `after=rev` never misses an update. */
  rev: number;
  id: Hex;
  block: number;
  ts: number;
  from: Hex;
  to: Hex;
  entry: Entry;
  /** "Service.Method" when it can be read from chain data, else null. */
  method: string | null;
  outcome: Outcome;
  /** The failure in plain words, null otherwise. */
  reason: string | null;
  /** Null when the block does not say: a message sent by an enacted vote, or by one of several calls of which some failed. */
  value: string | null;
  /** Bytes, all of them. Null in the same cases as `value`. */
  payload_size: number | null;
  /** Block of the reply or final status, null while open. */
  end_block: number | null;
  waits: number;
  /** The message that caused this one, when provable. */
  parent: Hex | null;
}

export interface LiveMessageDetail extends LiveMessage {
  block_hash: Hex;
  extrinsic: Hex | null;
  voucher: Hex | null;
  gas_limit: string | null;
  payload: Hex | null; // at most 4,096 bytes; payload_size is the real size
  /** Text of the payload arguments when an interface on chain decodes them. */
  interface: { id: Hex; entry: number; source_code: Hex | null } | null;
  reply: { id: Hex; block: number; payload: Hex | null; payload_size: number; text: string | null; value: string; code: string } | null;
  /** In chain order, at most 200 of `step_count`. `label` is plain words: "Queued", "Paused by the program", "Woken", "Replied". */
  steps: { block: number; ts: number; label: string; kind: 'queued' | 'waited' | 'woken' | 'sent' | 'event' | 'replied' | 'done' | 'failed' | 'expired' | 'read'; message: Hex | null; detail: string | null }[];
  step_count: number;
  /** Messages and events this one sent out, resolved from id hashes, and a user's reply to it. The first 200 of `child_count`. */
  children: LiveMessage[];
  child_count: number;
  /** Program to program messages in the same block. Their contents are not public. */
  hidden_in_block: number;
}

export interface Party { id: Hex; count: number; last_block: number; label: string | null; kind: 'program' | 'wallet' }

/** One stretch of blocks, at most 31 days, counted: messages of every entry but `event`, unless one entry is asked for. `ok` holds those that ran and those a program sent to a wallet. */
export interface Stretch {
  from_block: number;
  to_block: number;
  from_ts: number;
  to_ts: number;
  bins: { from_block: number; to_block: number; ok: number; failed: number; open: number }[];
  /** Blocks inside the stretch that were read. Outside them, a count of zero means "not read". */
  read: { from_block: number; to_block: number }[];
  total: number;
  /** Most recent first, at most 200 each. */
  senders: Party[];
  recipients: Party[];
  sender_count: number;
  recipient_count: number;
}

/** One sender and one recipient in a stretch. `bins` holds only the places in the stretch's own `bins` that have a message, newest first. */
export interface Pair { from: Hex; to: Hex; count: number; answered: number; failed: number; open: number; last_block: number; last_id: Hex; bins: [bin: number, count: number, failed: number][] }
export interface PairParty { id: Hex; label: string | null; kind: 'program' | 'wallet'; sent: number; got: number }
/** Who sent what to whom in one stretch of at most 31 days, counted as `Stretch` counts. */
export interface Pairs {
  from_block: number;
  to_block: number;
  from_ts: number;
  to_ts: number;
  bins: { from_block: number; to_block: number; from_ts: number; to_ts: number }[];
  /** Blocks inside the stretch that were read. Outside them, no message means "not read". */
  read: { from_block: number; to_block: number }[];
  rev: number;
  total: number;
  pair_count: number;
  sender_count: number;
  recipient_count: number;
  /** Most messages first, at most 2,000 of `pair_count`. */
  pairs: Pair[];
  /** Everyone in `pairs`. `sent` and `got` are their counts in the whole stretch. */
  parties: PairParty[];
}

/** What a group of messages did, in the past tense and said of whoever sent them: "swapped tokens". */
export interface Deed {
  key: string;
  text: string;
  count: number;
  /** Different senders of all of them. */
  senders: number;
  /** Who they are, most messages first, at most 64. */
  from: { id: Hex; count: number }[];
  failed: number;
  not_run: number;
  open: number;
  /** Different programs they went to or, for messages out of programs, came from. */
  programs: number;
  last_id: Hex;
  /** Most messages first, at most 50. `to` is the program; `method` is null when it cannot be read. */
  methods: { to: Hex; label: string | null; method: string | null; count: number }[];
}
/** What was done in one stretch of at most 31 days, counted as `Stretch` counts. The deed `unpublished` holds every message whose meaning is not published, and comes last. */
export interface Deeds {
  from_block: number;
  to_block: number;
  from_ts: number;
  to_ts: number;
  /** Blocks inside the stretch that were read. Outside them, no message means "not read". */
  read: { from_block: number; to_block: number }[];
  rev: number;
  total: number;
  /** The same length of time just before. Null when not all of it was read. */
  before: { total: number } | null;
  /** Equal parts of UTC time: hours up to two days, quarter days up to ten, whole days beyond. The first and the last can be cut short by the stretch. */
  bin_ms: number;
  /** `count` is null when nothing of the part was read. `by` holds each deed's messages by key, `blocks` the first and last block with one. */
  bins: { ts: number; count: number | null; failed: number; by: Record<string, number>; blocks: [number, number] | null }[];
  deeds: Deed[];
  /** Why messages failed or did not run, most first, at most 50. */
  reasons: { text: string; count: number; last_id: Hex }[];
}

/** Everything else on chain worth a row. `title` is one plain sentence without a full stop. */
export interface Activity {
  rev: number;
  block: number;
  ts: number;
  kind: 'program_created' | 'program_ended' | 'code_uploaded' | 'voucher' | 'bridge' | 'referendum' | 'treasury' | 'staking' | 'runtime';
  title: string;
  who: Hex | null;
  other: Hex | null;
  value: string | null;
  href: string | null;
}

export type WaitingKind = 'bridge' | 'voucher' | 'mailbox' | 'referendum' | 'validator' | 'payout' | 'spend';

/** Something on Vara that is open until somebody acts or a block passes. */
export interface Waiting {
  key: string; // stable across reads, e.g. "bridge:909"
  kind: WaitingKind;
  state: string; // two or three words: "Ready to deliver", "Expired, still funded", "Deciding", "No points"
  title: string; // one plain sentence
  /** Whose it is: the person who loses out while it waits. */
  who: Hex | null;
  other: Hex | null;
  value: string | null;
  since_block: number | null;
  since_ts: number | null;
  until_block: number | null;
  until_ts: number | null; // estimate from measured block time
  /** Who can end the wait and how, or what is in the way. Null when nobody can act. */
  action: string | null;
  href: string;
  facts: Record<string, string | number | null>;
}

/** `read_at` and `block` are those of the oldest reading used. A kind in `unread` was never read: its rows are unknown, not none.
 *  A kind in `failed` could not be read the last time: its rows are from the reading before, which can be older than now. */
export interface WaitingList { items: Waiting[]; read_at: number; block: number; unread: WaitingKind[]; failed: WaitingKind[] }

export interface BridgeTransfer {
  nonce: number;
  block: number;
  ts: number;
  from: Hex;
  destination: Hex; // 20 bytes
  hash: Hex;
  token: string | null; // "WVARA", "USDT"… in the words of the token's own contract, when the payload names one the bridge lists
  token_contract: Hex | null; // 20 bytes
  amount: string | null; // token units, raw
  decimals: number | null;
  receiver: Hex | null; // 20 bytes
  /** Ethereum itself says which are delivered. `unknown` is not delivered either, but a test delivery does not pass: `note` says why when that is known. */
  state: 'delivered' | 'ready' | 'needs_root' | 'unknown';
  /** Delivered in a final Ethereum block. While it is false a delivery could still be undone. */
  final: boolean;
  /** What stands in the way of it, or what it is when it is an order and not a transfer. No full stop at the end. */
  note: string | null;
  root_block: number | null; // the Vara block whose root on Ethereum covers it
  contract: Hex; // 20 bytes
  /** The chain has named another Ethereum contract since. This one still answers, but its WVARA is not the bridge's WVARA of today. */
  replaced: boolean;
  /** Present only while state is "ready" and the last reading worked. `simulated_at` is the time of the Ethereum block a read-only simulation of it succeeded in, under an hour ago. */
  delivery: { to: Hex; data: Hex; simulated_at: number } | null;
}

/** When something was last read from the chain, or looked at again and found unchanged. `ok` is false when the last attempt failed: the values are from `read_at`. */
export interface Reading { read_at: number; ok: boolean }
/** How an open vote stands, counted as the chain counts it. People can vote at every stage. */
export interface OpenVote {
  /** deposit: dropped unless somebody pays it. preparing, queued: waits for its first days to pass, or for a free place among votes of its kind. deciding: can pass or fail. confirming: has the shares it needs and must keep them for a while. */
  stage: 'deposit' | 'preparing' | 'queued' | 'deciding' | 'confirming';
  passes: boolean | null; // on the votes so far; null before deciding
  until_block: number | null; until_ts: number | null; // about when it is dropped, when deciding can begin, or when it closes on the votes so far
  deciding_block: number | null; deciding_ts: number | null; // when deciding began
  enough_block: number | null; enough_ts: number | null; // from when it has the shares it needs or, on the votes so far, will have them
  needs_now: { approval: number; support: number } | null; needs_at_close: { approval: number; support: number } | null; // the shares it needs, from 0 to 1, once deciding began
}
/** One vote of everybody who holds VARA. Amounts are in the smallest unit of VARA. */
export interface Vote {
  index: number;
  state: 'open' | 'passed' | 'rejected' | 'timed_out' | 'cancelled' | 'killed'; // timed_out: nobody paid the deposit without which it cannot be decided
  track: string | null; // the chain's name for its kind: "whitelisted_caller"
  words: string | null; // what it asks, to be read after "would"; null when that is not known
  calls: string[] | null; // the same by the chain's own names: "system.setCode"; empty when the call is not on the chain, null when it cannot be decoded
  to: Hex | null; value: string | null; // how much the treasury would pay, and to whom unless that is more than one account
  who: Hex; // who put it forward
  submitted_block: number; submitted_ts: number;
  ended_block: number | null; ended_ts: number | null;
  ayes: string; nays: string; // VARA for and against, each times the lock its voter chose. For a vote that ended: in the block before
  support: string; could_vote: string; // VARA of those who took part in favour or without a side, without locks, out of all that could vote
  open: OpenVote | null; // null once it ended
}
export interface VotesPage extends Reading { items: Vote[]; total: number; block: number } // every one, newest first; fewer than `total` when some could not be read yet
/** Who voted in one vote, the largest first. `adds_up`: all of them together are exactly what the chain counted in that block. `settled`: whose wallet it is was looked up for everybody who brings a hundredth of the votes or more. */
export interface Voters extends Reading { index: number; items: Voter[]; yes: string; no: string; adds_up: boolean; settled: boolean }
/** `amount` is the VARA it voted with; `yes` and `no` are what that counts for, with its lock and with votes handed to it (`handed`). `lock` is 0 to 6, `lock_ms` how long its VARA stays locked after the vote. */
export interface Voter { id: Hex; amount: string; yes: string; no: string; abstain: string; handed: string; lock: number; lock_ms: number; /** the wallet it is a numbered account of */ of: { id: Hex; number: number; shared: boolean } | null }

/** Every transfer counted, whichever page or state was asked for. Amounts are in the token's own units; `token` is null for orders to the bridge, which move none. Two tokens can have the same name: `token_contract` on Ethereum tells them apart. */
export interface BridgeSums {
  states: Record<BridgeTransfer['state'], number>;
  months: { month: string; tokens: { token: string | null; token_contract: Hex | null; decimals: number | null; count: number; amount: string }[] }[]; // "2026-12" in UTC, oldest first; months without any are left out
}
/** `total` counts the state asked for, or all. */
export interface BridgePage extends Page<BridgeTransfer>, Reading { eth_root_block: number; /** Vara sends nothing. */ paused: boolean; /** Nothing can be finished on Ethereum. */ paused_on_ethereum: boolean; block: number; sums: BridgeSums }
export interface BridgeOne extends BridgeTransfer { reading: Reading & { block: number } }

/** One event log emitted by the Vara.eth Router contract on Ethereum. */
export interface VaraEthEvent {
  block: number;
  tx_hash: Hex;
  log_index: number;
  topic0: Hex | null;
  topics: Hex[];
  data: Hex;
  ts: number | null;
  etherscan: string;
}

/** Aggregate Vara.eth Router and WVARA state plus incrementally scanned finalized Router logs. */
export interface VaraEthReading {
  router: Hex;
  wvara: Hex;
  ethereum_block: number;
  ethereum_ts: number;
  paused: boolean;
  validators: number;
  validators_threshold: number;
  programs: number;
  validated_codes: number;
  genesis_ms: number;
  last_batch_ms: number;
  last_batch_hash: Hex;
  days_since_last_batch: number;
  wvara_total_supply_raw: string;
  wvara_held_by_router_raw: string;
  scanned_from_block: number | null;
  scanned_to_block: number | null;
  events: VaraEthEvent[];
}
export interface VaraEth extends Reading, VaraEthReading {}

export interface ValidatorEra {
  id: Hex;
  name: string | null;
  points: (number | null)[]; // aligned with `eras`; null means not elected that era
  bonded: string; // latest era, own plus backers
  backers: number;
  commission: number | null; // percent
  silent_eras: number; // eras in a row, ending now, elected with zero points; can reach back past `eras`
}

/** `bonded`, `backers` and `commission` are those of the last of `eras`. `payouts` are the eras whose payouts were checked. */
export interface Validators extends Reading { era: number; era_ts: number; eras: number[]; block: number; items: ValidatorEra[]; payouts: { from_era: number; to_era: number } | null }

export interface LiveProgram {
  id: Hex;
  code_id: Hex | null;
  status: 'active' | 'exited' | 'terminated';
  inheritor: Hex | null;
  label: string | null;
  /** The name in the interface its code publishes, the one it is publicly known by, or the services in that interface. */
  label_source: 'interface' | 'known' | 'services' | null;
  /** What it is publicly known to do, when its name is the one it is known by. */
  what?: string;
  created_block: number | null;
  /** Inside the read window only. */
  messages: number;
  senders: number;
  last_block: number | null;
  methods: string[];
  has_interface: boolean;
}

/** A staking pool. Its members put VARA together, and it stands behind validators with it. `commission` is what it keeps of the rewards, in percent. */
export interface Pool {
  id: number;
  account: Hex; // where it keeps its stake
  name: string | null; // written by its owner, so it proves nothing about who that is
  state: 'open' | 'closed' | 'ending';
  members: number;
  staked: string;
  commission: number;
  /** Validators it stood behind in the last era, and how many of them earned nothing in it. Null when that was not read. */
  validators: number | null;
  silent: number | null;
}
export interface Pools extends Reading { block: number; items: Pool[] }

/** What the chain takes for a few common things, before the work a program does. Worked out by the chain's own rules in this block; nothing was sent. */
export interface Costs extends Reading { items: { key: 'send' | 'vote' | 'join' | 'collect' | 'back' | 'write'; fee: string }[] }
/** One address's share in a pool. `rewards` wait to be collected, and `leaving` comes free at `ts`. */
export interface Share { pool: number; name: string | null; state: Pool['state'] | null; staked: string; rewards: string; leaving: { amount: string; ts: number | null }[]; validators: number | null; silent: number | null }

export interface AddressView {
  id: Hex;
  ss58: string;
  kind: 'program' | 'wallet' | null; // null until the programs were read once
  /** Who it is publicly known to be, and where that is said. */
  known: { label: string; what: string; source: string } | null;
  program: LiveProgram | null;
  sent: number;
  received: number;
  first_block: number | null;
  last_block: number | null;
  balance: string | null; // free and set aside
  free: string | null; // what it can spend, unless a lock holds it
  waiting: Waiting[];
  unread: WaitingKind[]; // as in WaitingList
  failed: WaitingKind[];
  bridge: BridgeTransfer[];
  /** Validators this address backs, with how many eras in a row each earned nothing. */
  backing: { id: Hex; name: string | null; silent_eras: number }[] | null;
  /** Its share in a staking pool. Null when it has none, or when `share_read` is false. */
  share: Share | null;
  share_read: boolean;
  /** The staking pool whose VARA this account holds. */
  pool: Pool | null;
}

export interface Surfaces extends Reading { items: Surface[] }
export interface Surface { key: string; name: string; url: string; ok: boolean | null; detail: string; checked_at: number; since: number | null }

/** What everybody on Vara did, by days in UTC, oldest first. `source`: the page of Vara Explorer, which counts it. */
export interface Days extends Reading { items: Day[]; source: string }
/** `accounts` sent a transaction that day, `new_accounts` appeared (programs and vouchers get one too), `transactions` include those that failed, and `fees` were paid for them. `moved` is all VARA sent from one account to another. `to_programs` is counted here: the wallets that wrote to a program. Null when it was not counted. `whole` is false for a day that is not over or was not counted in full. */
export interface Day { date: string; whole: boolean; accounts: number | null; new_accounts: number | null; transactions: number | null; fees: string | null; moved: string | null; to_programs: number | null }

/** VARA that a release schedule on the chain still holds back. A part of it comes free with every block. */
export interface Release extends Reading {
  block: number;
  locked: string;
  months: { month: string; amount: string }[]; // what comes free in each month to come, like 2027-01; the first is the rest of the running one
  items: { id: Hex; locked: string; until_block: number; until_ts: number }[]; // most first
}

/** What VARA costs on the exchanges, in dollars, as CoinGecko (`source`) counts it. `volume` is what was traded in a day, `places` where, most first, and `days` the price at the start of each day in UTC, oldest first, with what was traded in the 24 hours before. */
export interface Market extends Reading {
  source: string;
  usd: number;
  value: number; // of all VARA that is in circulation
  volume: number;
  high: { usd: number; at: number };
  low: { usd: number; at: number };
  places: { name: string; volume: number }[];
  days: { date: string; usd: number; volume: number | null }[];
}

/** Every program that answers as a token. The name and the symbol are its own words, and anybody can use any. `supply` is in its smallest unit. */
export interface Tokens extends Reading { block: number; items: Token[] }
export interface Token {
  id: Hex;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  supply: string;
  /** For a token the bridge brought from Ethereum: its contract there, and how much of it the bridge's contracts hold, in a final block. */
  bridged: { token: Hex; held: string } | null;
  /** Inside the read window only. */
  messages: number;
  senders: number;
}

/** A block that is final and who made it. */
export interface Turn { block: number; ts: number; by: Hex | null; transactions: number; messages: number }
/** What the stream sends as `turns`: the blocks since the last one, oldest first. With the first of them, and when an era begins, come the validators and how many blocks each made since the era began, these included. */
export interface Turns { blocks: Turn[]; era?: number; makers?: { id: Hex; name: string | null; made: number }[] }

export interface LiveStatus {
  head: number | null; // newest indexed finalized block
  head_ts: number | null;
  first: number | null; // oldest indexed block
  first_ts: number | null;
  read: { from_block: number; to_block: number }[];
  gear_lag: number | null;
  block_ms: number | null; // measured over the last day
  messages: number;
  spec_version: number | null;
  stale: boolean; // no new block indexed for two minutes
  /** `read_at` and `block`: when each was last read, or looked at again and found unchanged. */
  facts: Record<string, { read_at: number; block: number | null; ok: boolean; error: string | null }>;
}

/** GET lists share one envelope. `next` goes back in as `before`. */
export interface Page<T> { items: T[]; next: number | null; total: number | null }

/** Pages of messages and activity. `total` is null for messages over more than 31 days when no party is named: that would count them all. */
export interface Rows<T> extends Page<T> {
  /** Everything up to here is counted in. Open /stream?after=rev to go on from this page without a gap. */
  rev: number;
  /** The blocks asked for that were read. Outside them, no row means "not read". */
  read: { from_block: number; to_block: number }[];
}
