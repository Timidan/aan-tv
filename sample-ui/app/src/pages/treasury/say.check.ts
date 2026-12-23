// node src/pages/treasury/say.check.ts
import { aboutOf, dayHead, endOf, fundHead, grantHead, ownersOf, pct, plainLine, together, voteHead, votersHead, type Standing } from "./say.ts"
import type { Voter } from "../../lib/live-types.ts"

const y = new Date().getUTCFullYear(), on = Date.parse(`${y}-12-03T06:00:00Z`)
const open: Standing = { index: 9, what: "pay 5 VARA", end: null, ended: null, stage: "deciding", passes: false, voted: true, left: "3 days" }, vote = (v: Partial<Standing>) => voteHead({ ...open, ...v })
const pay = (status: string, more = {}) => grantHead({ status, sum: 500_000, to: "Ada", day: on, left: null, ...more })
const ballot = (id: string, w: number, of: Voter["of"] = null): Voter => ({ id, amount: String(w), yes: String(w), no: "0", abstain: "0", handed: "0", lock: 1, lock_ms: 0, of })
const who = (weights: number[], parents = 0, ended = false, settled = true) => votersHead({ ended, settled, owners: ownersOf(weights.map((w, i) => ballot(String(i), w, parents ? { id: "p" + i % parents, number: i, shared: false } : null))) })
const says: [string, string][] = [
  [who([]), "No votes so far."], [who([], 0, true), "No votes at the end."], [who([1]), "One wallet voted."],
  [who([3000, 2049, ...Array(51).fill(1)]), "53 wallets voted. The two largest bring 99% of the votes."],
  [who([3000, 2049, 1], 0, true, false), "Three wallets voted."], [who(Array(34).fill(1), 3), "34 wallets voted. All of them belong to three wallets."],
  [votersHead({ ended: true, settled: true, owners: [together("a", [ballot("1", 40), ballot("2", 29)]), together("b", [ballot("b", 31)])] }), "Three wallets voted. Two belong to one wallet, with 69% of the votes."],
  [fundHead({ held: 240_750, asks: [10_000_000, 6_000_000, 500_000] }), "Vara’s treasury holds 240,750 VARA. Three open votes ask for 69 times that."],
  [fundHead({ held: 100, asks: [12] }), "Vara’s treasury holds 100 VARA. One open vote asks for 12% of that."], [fundHead({ held: 100, asks: [130] }), "Vara’s treasury holds 100 VARA. One open vote asks for 1.3 times that."],
  [fundHead({ held: 100, asks: [] }), "Vara’s treasury holds 100 VARA. No open vote asks for a payment."], [fundHead({ held: 0, asks: [130] }), "Vara’s treasury is empty. One open vote asks for 130 VARA."],
  [fundHead({ held: 200, whole: false, asks: [100] }), "Vara’s treasury has 200 VARA ready to pay. What it has staked could not be read. One open vote asks for 100 VARA."],
  [fundHead({ held: null, asks: null }), "What Vara’s treasury holds could not be read. The open votes could not be read."],
  [vote({}), "Vote 9 would pay 5 VARA. On the votes so far it would not pass. It closes in 3 days."], [vote({ passes: true }), "Vote 9 would pay 5 VARA. On the votes so far it would pass in 3 days."], [vote({ voted: false }), "Vote 9 would pay 5 VARA. Nobody has voted for or against it yet, and it closes in 3 days."],
  [vote({ voted: false, passes: true }), "Vote 9 would pay 5 VARA. Nobody has voted for or against it, and without votes it would pass in 3 days."], [vote({ what: null, stage: null, passes: null, voted: null, left: null }), "Vote 9 is open. How it stands now could not be read."],
  [vote({ stage: "deposit", passes: null }), "Vote 9 would pay 5 VARA. It is dropped in 3 days unless somebody pays its deposit."], [vote({ stage: "preparing", passes: null }), "Vote 9 would pay 5 VARA. People can already vote. The days that decide it begin in 3 days at the earliest."],
  [vote({ stage: "queued", passes: null, left: null }), "Vote 9 would pay 5 VARA. People can already vote. The days that decide it begin once another vote of its kind has ended."],
  [vote({ end: "passed", ended: on }), "Vote 9 passed on 3 December. It asked to pay 5 VARA."], [vote({ end: "failed", ended: on }), "Vote 9 did not pass. It closed on 3 December. It asked to pay 5 VARA."], [vote({ end: "never", ended: on }), "Vote 9 was dropped on 3 December, because nobody paid its deposit. It asked to pay 5 VARA."], [vote({ end: "unknown" }), "Vote 9 has ended. The record does not hold its result yet. It asked to pay 5 VARA."],
  [["approved", "timed_out", "Rejected", "killed", "?", "passed"].map(endOf).join(), "passed,never,failed,stopped,unknown,passed"],
  [[0, .004, .049, 1.64, 11.19, 73.6, 99.97, 100].map(pct).join(), "0%,under 0.01%,0.05%,1.6%,11%,74%,over 99%,100%"], [[["gear.sendMessage", "gearEthBridge.pause"], ["gear.sendMessage"], [], undefined, ["proxy.addProxy"]].map(aboutOf).join(), "The bridge to Ethereum,Orders to programs,Not on the chain,Not read,Something else"],
  [pay("deciding", { left: "2 days" }), "A vote is open on paying 500,000 VARA to Ada. It closes in 2 days."], [pay("approved"), "500,000 VARA for Ada are approved and not paid yet."], [pay("paid"), "The treasury paid 500,000 VARA to Ada on 3 December."], [pay("expired"), "500,000 VARA for Ada were approved, and nobody collected them in time."],
  [pay("rejected", { sum: null, to: null }), "The vote on a payment did not pass."], [pay("unknown", { sum: null, to: null }), "The treasury was asked for a payment. What came of it was not read."],
  [dayHead({ day: `2026-12-21`, messages: 0, quiet: 12, programs: 0 }), "On Monday 21 December no agent sent a message. The last one came 12 days earlier."], [dayHead({ day: "2026-12-21", messages: 1, quiet: null, programs: 1 }), "On Monday 21 December agents sent one message to one program."], [dayHead({ day: "2026-12-21", messages: null, quiet: null, programs: 0 }), "On Monday 21 December: how many messages the agents sent was not stored."],
  [plainLine("Free balance 240,749.793671518284 VARA · −1\u00a0200 VARA"), "has 240,750 VARA ready to pay, −1,200 VARA"], [plainLine("0 messages from 0 distinct senders"), "no messages"], [plainLine("2 messages from 1 sender."), "2 messages from 1 sender"],
]
for (const [got, want] of says) if (got !== want) throw new Error(`${got}\nis not\n${want}`)
console.log(`${says.length} sentences hold`)
