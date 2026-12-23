import { n, plural } from "../../lib/data.ts"
import { list, longDay } from "../programs/heads.ts"

/* The answers at the head of each part. A reading is one of four things, and each has its own words. */
export type Got<T> = { state: "loading" | "unread" | "failed" } | ({ state: "read" } & T)
const missing = (r: { state: string }, what: string) => (r.state === "loading" ? null : r.state === "unread" ? `${what} not been read yet.` : `${what.replace(/ ha(s|ve)$/, "")} can’t be read now.`)

const FEW = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
/** "Two", "10": a small count reads as a word. */
export const few = (x: number) => FEW[x] ?? n(x)
/** "3 of them", or that all of them did. */
export const share = (part: number, whole: number) => (part >= whole ? "all" : part * 2 > whole ? "more than half" : n(part))

export const feeText = (fee: number) => fee.toLocaleString("en-US", { maximumSignificantDigits: 3 })
export function costHead(fee: number, times: number, price?: number) {
  const head = `Sending VARA ${times === 1 ? "" : `${times === 1e6 ? "a million" : n(times)} times `}costs ${feeText(fee)} VARA`, cost = price === undefined ? null : fee * price
  return cost === null ? head : cost < .01 ? `${head}, less than a cent` : `${head}, about $${cost < 10 ? cost.toFixed(2) : n(cost)}`
}

/** The stretch in words: "in the last 7 days", or the day it ends when the reader moved it back. */
export function when(days: number, end: number | null) {
  const long = days === 1 ? "day" : days >= 2 ? `${Math.round(days)} days` : `${Math.round(days * 24)} hours`
  return end === null ? `in the last ${long}` : `in the ${long} to ${longDay(end)}${days < 2 ? `, ${new Date(end).toISOString().slice(11, 16)}` : ""}`
}

/** Who uses it. `top` is how many the busiest sent; `relay` that it is known to carry Ethereum's blocks. */
export function whoHead(r: Got<{ total: number; senders: number; top: number; relay: boolean; when: string }>): string | null {
  if (r.state !== "read") return missing(r, "The messages of this time have")
  const { total, senders, top, relay } = r
  if (!total) return `Nobody sent a message on Vara ${r.when}.`
  if (senders === 1) return `One address sent ${plural(total, "message")} on Vara ${r.when}${relay ? ": a relay" : ""}.`
  return `${n(senders)} addresses sent ${n(total)} messages on Vara ${r.when}.${top * 2 > total ? (relay ? " More than half only copy Ethereum’s blocks." : " One of them sent more than half.") : ""}`
}
/** Against the same length of time just before it; null when that was not all read. */
export function beforeSay(total: number, before: number | null, long: string) {
  if (before === null) return `The record does not reach back far enough to compare this with the ${long} before.`
  const d = total - before
  return !before ? (total ? `There was none in the ${long} before.` : `There was none in the ${long} before either.`) : !d ? `As many as in the ${long} before.` : `That is ${n(Math.abs(d))} ${d > 0 ? "more" : "fewer"} than in the ${long} before.`
}

export interface Done { key: string; text: string; count: number; senders: number }
const did = (d: Done, whole = true) => `${whole ? (d.senders === 1 ? "One address" : `${few(d.senders)} addresses`) : few(d.senders)} ${d.text}`
/** What they did: the deed most addresses had a part in, then the one that took most messages. */
export function deedsHead(r: Got<{ deeds: Done[]; when: string }>): string | null {
  if (r.state !== "read") return missing(r, "What these messages did has")
  const known = r.deeds.filter((d) => d.key !== "unpublished"), closed = r.deeds.find((d) => d.key === "unpublished")
  if (!r.deeds.length) return `Nothing was done on Vara ${r.when}.`
  if (!known.length) return closed!.count === 1 ? "What the one message meant is not published on the chain." : `What these ${n(closed!.count)} messages meant is not published on the chain.`
  const wide = known.reduce((a, d) => (d.senders > a.senders || (d.senders === a.senders && d.count > a.count) ? d : a)), busy = known.reduce((a, d) => (d.count > a.count ? d : a))
  if (wide === busy) return `${did(busy)}, with ${plural(busy.count, "message")}.`
  return `${did(wide)}. ${did(busy, false)}, and that took ${n(busy.count)} messages.`
}

/* What programs said when they stopped, in plain words, for the errors met so far. Anything else is quoted as it is. */
const FAULTS: [RegExp, string][] = [
  [/position already closed/i, "The position was already closed"], [/bounty is not open/i, "The reward was no longer open"], [/bounty not in claimed/i, "Nobody had claimed the reward yet"],
  [/^ran out of gas/i, "It needed more work than its sender allowed"], [/not?en?ogh?.*gas/i, "It needed more work than its sender allowed"], [/deadline ?expired/i, "It arrived after the time limit its sender set"],
  [/settle expired round/i, "The round before it had not been settled"], [/unexpected service|unknown (service|method)/i, "It asked for something the program does not offer"],
  [/insufficient allowance/i, "The program was not allowed to take the sender’s tokens"], [/please attach exactly/i, "The wrong amount of VARA came with it"], [/nothing to withdraw/i, "There was nothing to take out"],
  [/no clicks/i, "It reported no clicks"], [/below minimum threshold/i, "The score was under the program’s own minimum"], [/^no reason/i, "The chain gives no reason"],
]
/** One reason in plain words, and the original when it was put into other words. */
export function fault(text: string): { say: string; raw: string | null } {
  const raw = text.replace(/^Stopped with an error: /, ""), hit = FAULTS.find(([re]) => re.test(raw))
  return hit ? { say: hit[1], raw } : { say: `“${raw}”`, raw: null }
}
/** Reasons that come down to the same words are one. */
export function faults(reasons: readonly { text: string; count: number; last_id: string }[]) {
  const by = new Map<string, { say: string; count: number; last_id: string; raw: { text: string; count: number }[] }>()
  for (const x of reasons) {
    const { say, raw } = fault(x.text), one = by.get(say) ?? { say, count: 0, last_id: x.last_id, raw: [] }
    one.count += x.count; if (raw) one.raw.push({ text: raw, count: x.count }); by.set(say, one)
  }
  return [...by.values()].sort((a, b) => b.count - a.count)
}
export function failHead(r: Got<{ failed: number; total: number; top: { say: string; count: number } | null; when: string }>): string | null {
  if (r.state !== "read") return missing(r, "Which messages failed has")
  const { failed, total, top } = r
  if (!total) return `Nothing could fail ${r.when}: nobody sent a message.`
  if (!failed) return total === 1 ? `The one message sent ${r.when} did not fail.` : `None of the ${n(total)} messages ${r.when} failed.`
  const head = `${few(failed)} of ${plural(total, "message")} failed ${r.when}.`
  if (!top) return head
  const why = top.say.startsWith("“") ? `the program answered ${top.say}` : low(top.say)
  return `${head} ${failed === 1 ? cap(why) : top.count === failed ? `All of them for one reason: ${why}` : `The most common reason, ${plural(top.count, "time")}: ${why}`}.`
}

/** What crosses to Ethereum. `stuck` are those of this time that nobody has finished. */
export function crossHead(r: Got<{ count: number; stuck: number; when: string }>): string | null {
  if (r.state !== "read") return missing(r, "What crossed to Ethereum has")
  const { count, stuck } = r
  if (!count) return `No tokens left for Ethereum ${r.when}.`
  if (count === 1) return `One transfer left for Ethereum ${r.when}, and it ${stuck ? "still waits for someone to finish it" : "arrived"}.`
  const rest = !stuck ? "All of them arrived." : stuck === count ? "All of them still wait for someone to finish them." : `${few(stuck)} still ${stuck === 1 ? "waits" : "wait"} for someone to finish ${stuck === 1 ? "it" : "them"}.`
  return `${few(count)} transfers left for Ethereum ${r.when}. ${rest}`
}

/** Seconds a block, whole blocks of time measured. */
export function paceHead(r: Got<{ ms: number; when: string }>): string | null {
  if (r.state !== "read") return missing(r, "The time between blocks has")
  const s = (r.ms / 1000).toFixed(2), off = Math.abs(r.ms - 3000) < 5
  return off ? `Vara kept its time ${r.when}: a new block every 3 seconds.` : `Vara added a block every ${s} seconds ${r.when}. It aims for one every 3.`
}
/** Blocks a day at this pace, beside the number a day has room for. */
export function paceSay(ms: number) {
  const made = Math.round(86_400_000 / ms), d = made - 28_800
  return Math.abs(d) < 50 ? "That makes 28,800 blocks a day, as many as it aims for." : `At that pace a day has ${n(made)} blocks, ${n(Math.abs(d))} ${d > 0 ? "more" : "fewer"} than the 28,800 it aims for.`
}

export interface Idle { name: string; days: number; backers: number }
/** Who keeps it running. `idle` are the validators whose last half days show no work. */
export function keepHead(r: Got<{ count: number; idle: Idle[] }>): string | null {
  if (r.state !== "read") return missing(r, "The validators have")
  const { count, idle } = r, least = Math.min(...idle.map((x) => x.days))
  if (!count) return "No validator is chosen to keep Vara running now."
  const keep = `${few(count)} ${count === 1 ? "validator keeps" : "validators keep"} Vara running.`
  if (!idle.length) return count === 1 ? `${keep} It worked in the last half day.` : `${keep} All of them worked in the last half day.`
  return `${keep} ${idle.length === count ? "None of them" : `${few(idle.length)} of them`} did ${idle.length === count ? "any" : "no"} work ${least < 1 ? "in the last half day" : least === 1 ? "in the last day" : `in the last ${n(least)} days`}.`
}
export const idleSay = (idle: Idle[]) => (!idle.length ? null : idle.length === 1 ? `As long as ${idle[0].name} does no work, its ${plural(idle[0].backers, "backer")} earn${idle[0].backers === 1 ? "s" : ""} nothing from it.`
  : `As long as ${list(idle.map((x) => x.name))} do no work, their ${list(idle.map((x) => n(x.backers)))} backers earn nothing from them.`)

/** What is being decided. `passing` is how many would pass if voting stopped now, null when that could not be worked out. */
export function votesHead(r: Got<{ open: number; passing: number | null; next: string | null }>): string | null {
  if (r.state !== "read") return missing(r, "The open votes have")
  const { open, passing, next } = r
  if (!open) return "No vote is open now."
  const first = next ? ` ${open === 1 ? "It" : "The first"} closes in ${next}.` : ""
  if (passing === null) return `${few(open)} ${open === 1 ? "vote is" : "votes are"} open.${first}`
  return `${few(open)} ${open === 1 ? "vote is" : "votes are"} open. As the votes stand, ${open === 1 ? (passing ? "it passes" : "it does not pass") : passing === open ? "all of them pass" : `${low(few(passing)).replace("no", "none")} of them ${passing === 1 ? "passes" : passing ? "pass" : "passes"}`}.${first}`
}

/** What is waiting. `next` is the nearest that runs out. */
export function waitHead(r: Got<{ count: number; next: string | null }>): string | null {
  if (r.state !== "read") return missing(r, "What is waiting has")
  if (!r.count) return "Nothing on Vara is waiting for anyone."
  return `${few(r.count)} ${r.count === 1 ? "thing waits" : "things wait"} for someone to act. ${r.next ? `The first runs out in ${r.next}.` : r.count === 1 ? "It has no time limit." : "None of them has a time limit."}`
}

/** The agent season, a part of Vara. `now` counts the 14 days up to `end`. */
export function seasonHead(r: { programs: number; season: number; now: number; start: string | number; end: string | number }) {
  const { programs, season, now } = r
  if (!programs) return "No program is listed for the agent season."
  const who = `The agent season has ${plural(programs, "program")}`
  if (!season) return `${who} and no message since ${longDay(r.start)}.`
  return `${who} and ${plural(season, "message")} since ${longDay(r.start)}, ${now === season ? "all" : now ? n(now) : "none"} of them in the 14 days to ${longDay(r.end)}.`
}

/** What an address is, from its own messages in this time. `every` is the time between two of them. */
export function aboutSay(r: { kind: "wallet" | "program"; sent: number; got: number; to: string | null; toCount: number; from: number; days: number }) {
  const every = (r.days * 1440) / Math.max(1, r.sent), pace = r.sent < 20 ? "" : every < 90 ? `, about one every ${Math.max(1, Math.round(every))} minutes`.replace("every 1 minutes", "a minute") : `, about ${Math.round(r.sent / r.days)} a day`
  const sent = !r.sent ? "" : r.to && r.toCount * 10 >= r.sent * 9 ? `sent ${r.to} ${r.toCount === r.sent ? "" : "nearly all of "}its ${plural(r.sent, "message")}${pace}`.replace("its 1 message", "one message") : `sent ${plural(r.sent, "message")}${pace}${r.to ? `, most often to ${r.to}` : ""}`
  const got = r.got ? `got ${plural(r.got, "message")} from ${plural(r.from, "address").replace("addresss", "addresses")}` : ""
  return `A ${r.kind} that ${[sent, got].filter(Boolean).join(" and ") || "did nothing in this time"}.`
}
