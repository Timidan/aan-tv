import { n, worth } from "../../lib/data.ts"
import type { OpenVote, Voter } from "../../lib/live-types.ts"
import { few } from "../network/say.ts"
import { longDay } from "../programs/heads.ts"

/* The titles of the pages about VARA that is voted on, each right in every case. say.check.ts holds them. */

/** A share in %, never "0%" for a little and never "100%" for nearly all. */
export const pct = (x: number) => (x <= 0 ? "0%" : x < .01 ? "under 0.01%" : x >= 100 ? "100%" : x > 99 ? "over 99%" : `${+x.toFixed(x < 1 ? 2 : x < 10 ? 1 : 0)}%`)

/** A share beside the mark it has to reach: one just short of it never reads as the mark itself. */
export const near = (x: number, need?: number | null) => (need != null && x < need && pct(x) === pct(need) ? `just under ${pct(need)}` : pct(x))

/** An amount against what the treasury holds: "69 times that", "12% of that". */
export const against = (ask: number, held: number) => {
  const r = ask / held
  return r >= 9.5 ? `${n(r)} times that` : r >= 1.05 ? `${+r.toFixed(1)} times that` : r >= .995 ? "all of that" : `${pct(r * 100)} of that`
}

/** `asks` are the amounts that open votes ask for; null when they were not read. `whole` is false when `held` leaves out what is staked, because that was not read. */
export function fundHead({ held, whole = true, asks }: { held: number | null; whole?: boolean; asks: number[] | null }) {
  const has = held === null ? "What Vara’s treasury holds could not be read." : !whole ? `Vara’s treasury has ${worth(held)} ready to pay. What it has staked could not be read.` : held ? `Vara’s treasury holds ${worth(held)}.` : "Vara’s treasury is empty."
  if (!asks) return `${has} The open votes could not be read.`
  if (!asks.length) return `${has} No open vote asks for a payment.`
  const sum = asks.reduce((a, x) => a + x, 0)
  return `${has} ${asks.length === 1 ? "One open vote asks" : `${few(asks.length)} open votes ask`} for ${held && whole ? against(sum, held) : worth(sum)}.`
}

export type End = "passed" | "failed" | "never" | "stopped" | "unknown"
export const END: Record<End, string> = { passed: "Passed", failed: "Did not pass", never: "Dropped", stopped: "Stopped", unknown: "Not known yet" }
/** The chain's own word for how a vote ended. */
export const endOf = (state: string): End => (({ approved: "passed", confirmed: "passed", passed: "passed", rejected: "failed", timedout: "never", cancelled: "stopped", canceled: "stopped", killed: "stopped" }) as Record<string, End>)[state.toLowerCase().replace(/[^a-z]/g, "")] ?? "unknown"

/** What a vote is about, from the chain's own names of what it would do. The first that fits. */
const ABOUT: [RegExp, string][] = [
  [/^system\.(setCode|authorizeUpgrade)/, "Rules of the chain"], [/^treasury\./, "Payments"], [/^(gearEthBridge|beefy|grandpaSigner)\./, "The bridge to Ethereum"], [/^(staking|stakingRewards|nominationPools)\./, "Staking"],
  [/^(vesting|balances)\./, "Moving VARA"], [/^fellowship/, "The group of experts"], [/^referenda\./, "Another vote"], [/^gear\./, "Orders to programs"], [/^system\.remark/, "A text to agree to"],
]
export const aboutOf = (calls: readonly string[] | null | undefined) => (!calls ? "Not read" : !calls.length ? "Not on the chain" : ABOUT.find(([re]) => calls.some((c) => re.test(c)))?.[1] ?? "Something else")

/** Where an open vote stands, for a table or a list of facts. People can vote at every stage. */
export const STAGE: Record<OpenVote["stage"], string> = { deposit: "Waits for its deposit", preparing: "Not decided yet", queued: "Waits for a free place", deciding: "Being decided", confirming: "Has enough votes, must keep them" }
/** `what` follows "would", and is null when it was not read; `stage` is null when how an open vote stands was not read; `left` is the time to the end of that stage, in words. */
export interface Standing { index: number; what: string | null; end: End | null; ended: number | null; stage: OpenVote["stage"] | null; passes: boolean | null; voted: boolean | null; left: string | null }
/** What a vote asks, short enough for a title; a text that it quotes may be long. */
const short = (what: string) => (what.length > 120 ? `${what.slice(0, 110).replace(/\s+\S*$/, "")}…${what.includes("“") ? "”" : ""}` : what)
export function voteHead(v: Standing) {
  const it = `Vote ${v.index}`, on = v.ended ? ` on ${longDay(v.ended)}` : ""
  if (v.end) return `${{
    passed: `${it} passed${on}.`, failed: `${it} did not pass.${on && ` It closed${on}.`}`, never: `${it} was dropped${on}, because nobody paid its deposit.`,
    stopped: `${it} was stopped${on}.`, unknown: `${it} has ended. The record does not hold its result yet.`,
  }[v.end]}${v.what ? ` It asked to ${short(v.what)}.` : ""}`
  const close = v.left ? `closes in ${v.left}` : null
  const stands = !v.stage ? "How it stands now could not be read."
    : v.stage === "deposit" ? `It is dropped${v.left ? ` in ${v.left}` : ""} unless somebody pays its deposit.`
    : v.stage === "preparing" ? `People can already vote. The days that decide it begin ${v.left ? `in ${v.left} at the earliest` : "soon"}.`
    : v.stage === "queued" ? "People can already vote. The days that decide it begin once another vote of its kind has ended."
    : v.passes ? `${v.voted === false ? "Nobody has voted for or against it, and without votes it would pass" : "On the votes so far it would pass"}${v.left ? ` in ${v.left}` : ""}.`
    : v.voted === false ? `Nobody has voted for or against it yet${close ? `, and it ${close}` : ""}.`
    : `On the votes so far it would not pass.${close ? ` It ${close}.` : ""}`
  return `${it} ${v.what ? `would ${short(v.what)}` : "is open"}. ${stands}`.trim()
}

export function together(id: string, items: Voter[]) {
  const sum = (key: "amount" | "yes" | "no") => items.reduce((a, v) => a + BigInt(v[key]), 0n), yes = sum("yes"), no = sum("no")
  return { id, items, yes, no, weight: yes + no, amount: sum("amount") }
}
export type Owner = ReturnType<typeof together>

export function ownersOf(items: Voter[]) {
  const groups = new Map<string, Voter[]>()
  for (const v of items) {
    const id = v.of?.id ?? v.id
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(v)
  }
  return [...groups].map(([id, group]) => together(id, group)).sort((a, b) => Number(b.weight - a.weight))
}

const count = (x: number) => x === 10 ? "Ten" : few(x)
export function votersHead({ owners, ended, settled }: { owners: Owner[]; ended: boolean; /** nobody large is still being looked up, so what is said about owners holds */ settled: boolean }) {
  const wallets = owners.reduce((a, o) => a + o.items.length, 0)
  if (!wallets) return ended ? "No votes at the end." : "No votes so far."
  if (wallets === 1) return "One wallet voted."
  const first = `${count(wallets)} wallets voted.`, many = count(owners.length).toLowerCase()
  const total = owners.reduce((a, o) => a + o.weight, 0n), groups = owners.filter((o) => o.items.length > 1), grouped = groups.reduce((a, o) => a + o.items.length, 0)
  const whose = `${count(groups.length).toLowerCase()} wallet${groups.length === 1 ? "" : "s"}`
  if (groups.length && grouped === wallets) return `${first} All of them belong to ${whose}.`
  if (!total || !settled) return first
  const part = (x: bigint) => pct(x < total ? Math.min(Number(x) / Number(total) * 100, 99.9) : 100)
  if (groups.length) return `${first} ${count(grouped)} belong to ${whose}, with ${part(groups.reduce((a, o) => a + o.weight, 0n))} of the votes.`
  let sum = 0n, i = 0
  while (sum * 10n < total * 9n) sum += owners[i++].weight
  if (i === owners.length && i > 1) return `${first} It takes ${i === 2 ? "both" : `all ${many}`} to reach 90% of the votes.`
  return `${first} The ${i === 1 ? "largest brings" : `${count(i).toLowerCase()} largest bring`} ${part(sum)} of the votes.`
}

export interface Asked { status: string; sum: number | null; to: string | null; day: number | null; left: string | null }
export function grantHead({ status, sum, to, day, left }: Asked) {
  const amount = sum === null ? "a payment" : worth(sum), what = amount.includes(", about") ? `${amount},` : amount, What = sum === null ? "A payment" : what, vote = sum === null ? "a payment" : `paying ${what}`, whom = to ? ` to ${to}` : "", on = day ? ` on ${longDay(day)}` : ""
  switch (status) {
    case "deciding": return `A vote is open on ${vote}${whom}.`.replace(",.", ".") + `${left ? ` It closes in ${left}.` : ""}`
    case "approved": return `${What}${to ? ` for ${to}` : ""} ${sum === null ? "is" : "are"} approved and not paid yet.`
    case "paid": return `The treasury paid ${what}${whom}${on}.`.replace(",.", ".")
    case "expired": return `${What}${to ? ` for ${to}` : ""} ${sum === null ? "was" : "were"} approved, and nobody collected ${sum === null ? "it" : "them"} in time.`
    case "rejected": return `The vote on ${vote}${whom} did not pass.`
    case "timed_out": return `The vote on ${vote}${whom} was dropped, because nobody paid its deposit.`
    case "cancelled": return `The vote on ${vote}${whom} was stopped.`
    default: return `The treasury was asked for ${what}${to ? ` for ${to}` : ""}. What came of it was not read.`.replace(",.", ".")
  }
}

/** One day of the agent season. `messages` is null when the day's count was not stored; `quiet` is the days without one. */
export function dayHead({ day, messages, quiet, programs }: { day: string; messages: number | null; quiet: number | null; programs: number }) {
  const on = `On ${new Date(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "")}`
  if (messages === null) return `${on}: how many messages the agents sent was not stored.`
  if (!messages) return `${on} no agent sent a message.${quiet && quiet > 1 ? ` The last one came ${n(quiet)} days earlier.` : ""}`
  return `${on} agents sent ${messages === 1 ? "one message" : `${n(messages)} messages`}${programs ? ` to ${programs === 1 ? "one program" : `${n(programs)} programs`}` : ""}.`
}

/** The words of a stored edition line, without the chain's jargon and with whole VARA. Its numbers stay as they were stored. */
export const plainLine = (s: string) => s.replace(/Free balance ([\d.,\s ]+?) VARA/, (_, v: string) => `has ${n(Number(v.replace(/[^\d.]/g, "")))} VARA ready to pay`).replace(/(\d) (?=\d{3})/g, "$1,").replace("Finalized block", "read at block").replace("router program", "program").replace("distinct sender", "sender").replace("wallet joined", "agent").replaceAll(" · ", ", ").replace(/^0 (message|chat)/, "no $1").replace(/ from 0 senders?/, "").replace(/\.$/, "")
