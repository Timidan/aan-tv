// What the landing says of a day, in every case that can come up. Checked by landing.check.ts.
const many = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`

export interface DayRead { total: number; senders: number; recipients: number; /** none, some or all of the day was read */ read: "none" | "some" | "all" }
/** The line under the heading. */
export function dayLine(d: DayRead | null, failed: boolean): string {
  if (!d) return failed ? "The last day can't be read right now, so no count is shown." : "Reading the last day."
  if (d.read === "none") return "The last day has not been read yet."
  if (!d.total) return d.read === "all" ? "Nobody sent a message in the last day." : "No message so far in the part of the last day that was read."
  return `${many(d.total, "message")} in the last day${d.read === "some" ? ", with parts of it not read yet" : ""}, from ${many(d.senders, "sender")} to ${many(d.recipients, "recipient")}.`
}

export interface WaitRead { count: number; /** how long until the next one closes, in words */ next: string | null; unread: number }
export function waitLine(w: WaitRead | null, failed: boolean): string {
  if (!w) return failed ? "What is waiting can't be read right now" : "Reading what is waiting"
  if (!w.count) return w.unread ? "What is waiting has not all been read" : "Nothing is waiting"
  return `${many(w.count, "thing")} ${w.count === 1 ? "is" : "are"} waiting${w.next ? `. The next one closes in ${w.next}` : ""}`
}

/** The heading over what was done: `top` is the commonest deed, null when its meaning is not published. */
export function didLine(top: { did: string | null; count: number } | null, total: number): string {
  if (!top || !total) return "Nothing was done in the last day"
  if (top.count * 2 <= total) return "What was done in the last day"
  const share = top.count === total ? (total === 1 ? "The day's only message" : "Every message of the day") : "Most messages of the day"
  return top.did ? `${share} ${top.did}` : `${share} asked for something whose meaning is not published`
}

/** The heading over the rails. Null is what was not read, and is left out. */
export function followLine(used: number | null, open: number | null): string {
  const a = used === null ? "" : `${used ? many(used, "program") : "No program"} ${used > 1 ? "were" : "was"} used in the last 30 days`, b = open === null ? "" : open ? `${many(open, "vote")} ${open === 1 ? "is" : "are"} open` : "No vote is open"
  return a && b ? `${a}. ${b}` : a || b
}
