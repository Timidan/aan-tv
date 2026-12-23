import { useSearchParams } from "react-router"
import { about, figure, momentTip, n, varaNumber } from "@/lib/data"
import { eras } from "@/lib/plain"
import { fmtBlock } from "@/components/between"
import type { LiveStatus, ValidatorEra, Waiting, WaitingKind } from "@/lib/live"

/* Who has to act. The backend words each row; this only sorts rows under the party that can end the wait. */
export type Actor = "anyone" | "owner" | "reader" | "voters" | "backers" | "relayer" | "nobody"
export const ACTORS: [Actor, string][] = [
  ["anyone", "Anyone can act"], ["owner", "The owner can act"], ["reader", "The wallet it was left for can act"], ["voters", "Voters decide"],
  ["backers", "Backers can move"], ["relayer", "A relay has to act"], ["nobody", "Nobody can act yet"],
]
export function actorOf(w: Waiting): Actor {
  if (w.kind === "bridge") return w.state === "Ready to deliver" ? "anyone" : w.state === "Waiting for proof" ? "relayer" : "nobody"
  if (w.action === null) return "nobody"
  if (w.kind === "referendum") return w.state === "Waiting for a deposit" ? "anyone" : "voters"
  // a payment whose first block is still ahead, or that the chain pays by itself, is in nobody's hands
  if (w.kind === "spend") return w.since_block === null ? "nobody" : "anyone"
  return ({ voucher: "owner", mailbox: "reader", validator: "backers", payout: "anyone" } as const)[w.kind]
}

/** A length of time in whole words: "40 minutes", "3 years". */
export function span(ms: number) {
  const s = Math.abs(ms) / 1000
  const [v, unit] = s < 90 ? [s, "second"] : s < 5400 ? [s / 60, "minute"] : s < 172800 ? [s / 3600, "hour"] : s < 86400 * 60 ? [s / 86400, "day"] : s < 86400 * 365 * 2 ? [s / (86400 * 30.44), "month"] : [s / (86400 * 365.25), "year"]
  const r = Math.round(v)
  return `${r} ${unit}${r === 1 ? "" : "s"}`
}

export const estimate = (ts: number | null) => ts === null ? undefined : `Estimated ${momentTip(ts)}`

/** When a wait began, or what happens at the block it waits for, in words. Null when the chain gives neither. */
export function whenOf(w: Waiting, now: number): { text: string; tip: string } | null {
  if (w.until_block !== null) {
    // the block ends a phase, and the row says what follows: "Starts confirming, on the votes so far"
    const then = w.facts.then ? String(w.facts.then) : "closes", comma = then.indexOf(","), end = comma < 0 ? then.length : comma
    const when = w.until_ts === null ? "" : w.until_ts > now ? ` in ${span(w.until_ts - now)}` : " now"
    return { text: then[0].toLowerCase() + then.slice(1, end) + when + then.slice(end), tip: estimate(w.until_ts) ?? `At block ${fmtBlock(w.until_block)}` }
  }
  if (w.since_block !== null) return { text: w.since_ts === null ? "waiting" : `for ${span(now - w.since_ts)}`, tip: w.since_ts === null ? `Since block ${fmtBlock(w.since_block)}` : momentTip(w.since_ts) }
  return null
}

/** The amount of a row in its own unit: the bridge counts in the token it pays on Ethereum. */
export const amountOf = (w: Pick<Waiting, "kind" | "value">) => `${figure(w.value!)} ${w.kind === "bridge" ? "WVARA" : "VARA"}`
export const ROW = "wt-row grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 border-b border-border py-2.5 text-bone hover:bg-secondary md:grid-cols-[9.5rem_minmax(0,1fr)_9rem_11rem] xl:grid-cols-[9.5rem_minmax(0,1fr)_9rem_16rem]"

export const READING: Record<WaitingKind, [fact: string, words: string]> = {
  bridge: ["bridge", "bridge transfers"], voucher: ["vouchers", "vouchers"], mailbox: ["mailbox", "mailbox messages"], referendum: ["votes", "votes"],
  validator: ["validators", "validators"], payout: ["payouts", "staking payouts"], spend: ["spends", "treasury payments"],
}
export const ALL_KINDS = Object.keys(READING) as WaitingKind[]
export const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`)

/** Whether every kind asked for was read, and read without a failure since. */
export const wholeReading = (status: LiveStatus | null, unread: WaitingKind[], kinds = ALL_KINDS) =>
  !!status && !status.stale && !unread.length && kinds.every((k) => status.facts[READING[k][0]]?.ok)

export const ADDRESS = /^(0x[0-9a-fA-F]{64}|[1-9A-HJ-NP-Za-km-z]{46,50})$/

/** The reader's own address, kept in the address bar as `who`. */
export function useWho() {
  const [params, setParams] = useSearchParams()
  const who = params.get("who") || null
  const setWho = (next: string | null) => {
    const p = new URLSearchParams(params)
    if (next) p.set("who", next); else p.delete("who")
    p.delete("at")
    setParams(p, { replace: true, preventScrollReset: true })
  }
  return [who, setWho] as const
}

/** What is true of one validator and what follows from it, in days and plain words. */
export function sentence(v: ValidatorEra) {
  const all = v.points.length, chosen = v.points.filter((p) => p !== null).length, idle = v.points.filter((p) => p === 0).length
  const backers = v.backers === 1 ? "one backer" : `${n(v.backers)} backers`
  const first = v.silent_eras > 0 ? `Chosen to add blocks, and it has added none for ${eras(v.silent_eras)}. While it does no work, the ${backers} behind it earn nothing from it.`
    : !chosen ? `Not chosen to add blocks at any time in the last ${eras(all)}.`
    : `Chosen to add blocks for ${chosen === all ? "all" : `${eras(chosen)} out`} of the last ${eras(all)}${idle ? `, and it added none for ${eras(idle)} of that` : ", and at work throughout"}.`
  return `${first} ${about(varaNumber(v.bonded))} VARA from ${backers} and itself stand behind it. ${v.commission === null ? "What it keeps of the rewards was not read." : `It keeps ${v.commission}% of the rewards before its backers are paid.`}`
}

/** What a vote would do, without the chain's own words. */
export const wants = (w: Waiting) => { const s = w.title.replace(/^Referendum \d+ (would )?/i, ""); return s.charAt(0).toUpperCase() + s.slice(1) }
/** Whether an open vote would pass as it stands; null while the days that decide it have not begun. */
export const passes = (w: Waiting) => (/^(Deciding|Confirming)$/.test(w.state) && w.facts.then ? /^Passes/.test(String(w.facts.then)) : null)
/** Whether its date is an end. For a vote that waits its turn, the date is when the days that decide it can begin. */
export const ends = (w: Waiting) => w.until_ts !== null && !/^(Preparing|In the queue)$/.test(w.state)
/** Transfers that are ready, through a contract the bridge has since replaced: they pay out the old token. */
export const throughOld = (items: readonly Waiting[], today?: string) => items.filter((w) => today && w.kind === "bridge" && w.state === "Ready to deliver" && w.value !== null && w.facts.contract !== today)
/** "3 orders": what is on its way to stop those transfers for good. */
export const stopsOf = (old: readonly Waiting[]) => /(\d+ orders|An order) to pause/.exec(old[0]?.action ?? "")?.[1] ?? null
/** How many things stand in the rows: one row can hold many vouchers or transfers. */
export const things = (rows: readonly Waiting[]) => rows.reduce((a, w) => a + (w.kind === "voucher" ? Number(w.facts.vouchers ?? 1) : w.kind === "bridge" ? String(w.facts.nonces ?? "").split(", ").length : 1), 0)
/** The validators that work, that were chosen and do nothing, and that were not chosen this time. */
export const keeping = (all: readonly ValidatorEra[]) => { const idle = all.filter((v) => v.silent_eras > 0), off = all.filter((v) => !v.silent_eras && v.points.at(-1) == null); return { idle, off, work: all.length - idle.length - off.length } }

const total = (rows: Waiting[]) => rows.reduce((a, x) => a + BigInt(x.value ?? 0), 0n).toString()
/** What waits with no end to it, a sentence a kind. */
export function endless(items: Waiting[]): { key: string; count: number; say: string; then: string }[] {
  const of = (kind: WaitingKind, re = /./) => items.filter((x) => x.kind === kind && x.until_block === null && re.test(x.state)), ready = of("bridge", /^Ready/), stuck = of("bridge", /^Not/), proof = of("bridge", /proof/), tickets = of("voucher"), idle = of("validator"), pay = of("payout"), spend = of("spend"), mail = of("mailbox"), votes = of("referendum")
  const many = (c: number, one: string, more: string) => (c === 1 ? one : more)
  return ([
    ["ready", things(ready), (c) => many(c, "transfer to Ethereum is ready to finish", "transfers to Ethereum are ready to finish"), "Anyone can finish one with a transaction on Ethereum."],
    ["stuck", things(stuck), (c) => many(c, "transfer has left Vara and cannot arrive yet", "transfers have left Vara and cannot arrive yet"), stuck.length ? "What pays it out on Ethereum holds too little." : ""],
    ["proof", things(proof), (c) => many(c, "order to the bridge is not proved on Ethereum yet", "orders to the bridge are not proved on Ethereum yet"), "A relay has to do that."],
    ["voucher", things(tickets), (c) => many(c, "voucher for fees has expired and still holds VARA", "vouchers for fees have expired and still hold VARA"), tickets.length ? `Their owners can take back ${amountOf({ kind: "voucher", value: total(tickets) })}.` : ""],
    ["validator", idle.length, (c) => many(c, "validator earns its backers nothing", "validators earn their backers nothing"), "Each backer can choose others."],
    ["payout", pay.length, (c) => many(c, "reward for validators is not collected", "rewards for validators are not collected"), "Anyone can have it paid out."],
    ["spend", spend.length, (c) => many(c, "payment from the treasury is not collected", "payments from the treasury are not collected"), "Anyone can have it paid out."],
    ["mailbox", mail.length, (c) => many(c, "message to a wallet is unread", "messages to wallets are unread"), "Only the wallet they went to can answer."],
    ["referendum", votes.length, (c) => many(c, "vote waits for its turn to be decided", "votes wait for their turn to be decided"), "People can already vote."],
  ] as [string, number, (c: number) => string, string][]).filter((x) => x[1]).map(([key, count, say, then]) => ({ key, count, say: say(count), then }))
}
