import { n, plural } from "../../lib/data.ts"
import type { LiveMessage, LiveMessageDetail } from "../../lib/live-types.ts"

/** "147 231.09", "0.0012": never 0 for an amount that is not. */
export const figure = (raw: string) => {
  const v = Number(raw) / 1e12
  return v.toLocaleString("en-US", v < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 })
}
const inVara = (raw: string) => `${figure(raw)}\u00a0VARA`
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)

// an account that is empty cannot be paid less than this, so what happened to a smaller amount is not known
const LEAST = 10n ** 13n

/** What the chain says happened to one message, in plain sentences. */
export function whatHappened(m: LiveMessageDetail): string {
  // an amount the block does not state is left out: unknown is not zero, so nothing is said of it
  const raw = m.value ?? "0", value = BigInt(raw), carried = value > 0n && `The message carried ${inVara(raw)}.`
  const back = m.reply && BigInt(m.reply.value) > 0n ? inVara(m.reply.value) : null
  const later = (block: number) => (block === m.block ? "in the same block" : `${plural(block - m.block, "block")} later`)
  const end = later(m.end_block ?? m.block), made = m.entry === "init"
  const paused = m.waits > 0 ? `, paused ${m.waits === 1 ? "once" : m.waits === 2 ? "twice" : `${n(m.waits)} times`}` : ""
  // a program that paused has already taken the value, and then its reply returns none of it
  const refund = carried && (!m.reply ? carried : back ? `${back} went back to the sender.` : `Its reply did not return the ${inVara(raw)} it carried.`)
  const sent = m.children.filter((c) => c.entry === "sent"), paid = sent.some((c) => c.value === null) ? [] : sent.filter((c) => c.value !== "0"), to = new Set(paid.map((c) => c.to))
  const out = paid.length > 0 && `The program sent ${inVara(String(paid.reduce((sum, c) => sum + BigInt(c.value!), 0n)))} to ${to.size > 1 ? `${n(to.size)} addresses` : to.has(m.from) ? "the sender" : "another address"}.`
  const say = (...parts: (string | false | null)[]) => parts.filter(Boolean).join(" ")
  switch (m.outcome) {
    case "answered": return say(made ? `It created the program, which replied ${end}.` : `The program ran it${paused} and replied ${end}.`, carried, back && `The reply carried ${back}.`, out)
    case "done": return say(made ? `It created the program ${end}.` : paused ? `The program ran it${paused} and finished ${end}. It sent no reply of its own.` : `The program ran it ${end} and sent no reply of its own.`, carried, out)
    case "failed": return say(made && "The program was not created.", `It ${lower(stop(m.reason ?? "failed"))}`, refund, out)
    case "not_run": return say(m.reason ? `It did not run: ${lower(stop(m.reason))}` : "It did not run.", refund)
    case "waiting": return say("The program ran it and paused. It has not finished.", carried)
    case "queued": return say("It is in the queue. No program has run it yet.", carried)
    case "sent": {
      if (m.entry === "event") return "The program published this event. It has no recipient."
      const last = m.steps.at(-1)
      if (last?.kind === "expired") return say(`Nobody read it, and it expired ${later(last.block)}.`, value >= LEAST ? `The ${inVara(raw)} it carried went to the recipient.` : carried)
      if (last?.kind === "read" && last.label === "Read" && value > 0n) return `The recipient took the ${inVara(raw)} it carried, ${later(last.block)}.`
      if (last?.kind === "read") return say(`The recipient ${last.label === "Read" ? "read" : "answered"} it ${later(last.block)}.`, carried)
      return say("The program sent it. Nothing on the chain says it was read.", carried)
    }
  }
}

/** What a message asked for, only where the program is known: whose program, which method, what its sender did, and what it tried when it failed. The same meanings as core/src/live/deeds.ts. */
const DEEDS: [of: RegExp, method: RegExp, did: string, tried: string][] = [
  [/^Bridge light client/, /^(PrepareBootstrap$|Service(SyncUpdate|ReplayBack|Preparation)\.)/, "brought Ethereum's blocks to Vara", "bring Ethereum's blocks to Vara"],
  [/^Bridge token manager$/, /^VftManager\.RequestBridging$/, "asked to move tokens to Ethereum", "move tokens to Ethereum"],
  [/^Bridging payment$/, /^BridgingPayment\.PayFees$/, "paid for delivery to Ethereum", "pay for delivery to Ethereum"],
  [/^Bridge historical proxy$/, /^HistoricalProxy\.Redirect$/, "passed on proof of a payment made on Ethereum", "pass on proof of a payment made on Ethereum"],
  [/^RivrDEX .+ pool$/, /^Pair\.Swap/, "swapped tokens", "swap tokens"],
  [/^RivrDEX .+ pool$/, /^Pair\.AddLiquidity$/, "put tokens into a swap pool", "put tokens into a swap pool"],
  [/^RivrDEX .+ pool$/, /^Pair\.RemoveLiquidity$/, "took tokens out of a swap pool", "take tokens out of a swap pool"],
  [/^(W[A-Z]+$|Wrapped VARA|GrowStreams VARA)/, /\.Transfer(From)?$/, "sent tokens", "send tokens"],
  [/^(W[A-Z]+$|Wrapped VARA|GrowStreams VARA)/, /\.Approve$/, "allowed a program to spend tokens", "allow a program to spend tokens"],
  [/^(Wrapped VARA|GrowStreams VARA)/, /^(VftNativeExchange\.Mint|SuperTokenService\.WrapNative)$/, "turned VARA into a token that programs can use", "turn VARA into a token that programs can use"],
  [/^(Wrapped VARA|GrowStreams VARA)/, /^(VftNativeExchange\.Burn(All)?|SuperTokenService\.UnwrapNative)$/, "turned tokens back into VARA", "turn tokens back into VARA"],
  [/^GrowStreams streams/, /^StreamService\.CreateStream$/, "started a payment that runs by the second", "start a payment that runs by the second"],
  [/^GrowStreams streams/, /^StreamService\.StopStream$/, "stopped a payment that runs by the second", "stop a payment that runs by the second"],
  [/^GrowStreams streams/, /^StreamService\.Withdraw$/, "cashed in a payment that runs by the second", "cash in a payment that runs by the second"],
  [/^GrowStreams bounties$/, /^BountyService\.CreateBounty$/, "offered a reward for work", "offer a reward for work"],
  [/^GrowStreams bounties$/, /^BountyService\.ClaimBounty$/, "claimed a reward for work", "claim a reward for work"],
  [/^GrowStreams bounties$/, /^BountyService\.VerifyAndStartStream$/, "accepted work and started paying for it", "accept work and start paying for it"],
  [/^GrowStreams perps desk$/, /\.OpenStockPosition$/, "opened a position on a stock price", "open a position on a stock price"],
  [/^GrowStreams perps desk$/, /\.CloseStockPosition$/, "closed a position on a stock price", "close a position on a stock price"],
  [/^GrowStreams perps desk$/, /\.PushOraclePrices$/, "reported prices", "report prices"],
  [/^GrowStreams spot order book$/, /\.PlaceSpotOrder$/, "placed an order to buy or sell", "place an order to buy or sell"],
  [/^GrowStreams spot order book$/, /\.FillSpotOrder$/, "filled an order to buy or sell", "fill an order to buy or sell"],
]
type Asked = Pick<LiveMessage, "entry" | "method" | "outcome">
/** The deed of a message to a known program, in ordinary words; null when what it means is not known. */
export const known = (m: Pick<LiveMessage, "entry" | "method">, program: string) => (m.entry === "handle" && m.method ? DEEDS.find(([of, method]) => of.test(program) && method.test(m.method!)) ?? null : null)
/** The last part of a method's name as words: "Names.SetPrimary" is “set primary”. */
const spoken = (method: string) => `“${method.split(".").at(-1)!.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()}”`
/** What the sender did, to be read after its name: "brought Ethereum's blocks to Vara". `program` is the name of the recipient. */
export function deed(m: Asked, program: string): string {
  const d = known(m, program), bad = m.outcome === "failed" || m.outcome === "not_run", open = m.outcome === "queued" || m.outcome === "waiting"
  if (d) return bad ? `tried to ${d[3]}` : open ? `asked to ${d[3]}` : d[2]
  if (m.entry === "init") return bad ? "tried to create a program" : open ? "asked to create a program" : "created a program"
  if (m.entry === "sent") return "wrote to a wallet"
  if (m.entry === "event") return "published an event"
  if (m.entry === "reply") return "replied to a program"
  return m.method ? `asked a program for ${spoken(m.method)}` : "sent a message whose meaning is not published on the chain"
}
/** The heading of one message, to be read after its sender's name: what comes before the recipient's name, whether that name follows, and what comes after it. */
export function asked(m: Asked, program: string): [before: string, whom: boolean, after: string] {
  const end = m.outcome === "failed" ? ", and it failed" : m.outcome === "not_run" ? ", and it did not run" : m.outcome === "waiting" ? ", and it is not finished" : m.outcome === "queued" ? ", and it has not run yet" : ""
  if (known(m, program)) return [`${deed(m, program)}${end}`, false, ""]
  if (m.entry === "init") return [end ? "tried to create the program" : "created the program", true, end]
  if (m.entry === "event") return ["published an event", false, ""]
  if (m.entry === "sent") return ["wrote to", true, ""]
  if (m.entry === "reply") return ["replied to", true, end]
  return m.method ? ["asked", true, ` for ${m.method}${end}`] : ["sent", true, ` a message whose meaning is not published on the chain${end}`]
}
/** The steps with a run of pauses told once: a program can pause and go on dozens of times in one block. */
export function told(steps: LiveMessageDetail["steps"]) {
  const out: (LiveMessageDetail["steps"][number] & { pauses?: number })[] = []
  for (const s of steps) {
    const last = out.at(-1)
    if (s.kind === "waited" && last?.pauses && s.block === last.block) last.pauses++
    else if (s.kind === "woken" && last?.pauses && s.block === last.block) last.label = "Paused and went on"
    else out.push(s.kind === "waited" ? { ...s, pauses: 1 } : { ...s })
  }
  return out.map((s) => ((s.pauses ?? 0) > 1 ? { ...s, label: `${s.label} ${n(s.pauses!)} times` } : s))
}
