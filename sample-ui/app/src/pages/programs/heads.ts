import { fmtMoment, n, plural } from "../../lib/data.ts"
import type { Deeds, LiveProgram } from "../../lib/live-types.ts"

/** "20 November", with the year when it is not this one. */
export const longDay = (ts: number | string, now = Date.now()) => {
  const d = new Date(ts)
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC", ...(d.getUTCFullYear() !== new Date(now).getUTCFullYear() && { year: "numeric" }) })
}
/** How long ago, in the unit a person would use. */
export const ago = (ts: number, now = Date.now()) => {
  const min = Math.max(0, Math.round((now - ts) / 60_000))
  if (min < 2) return "just now"
  if (min < 60) return `${min} minutes ago`
  if (min < 48 * 60) return min < 120 ? "an hour ago" : `${Math.floor(min / 60)} hours ago`
  const days = Math.floor(min / 1440)
  return days < 60 ? `${days} days ago` : `on ${longDay(ts, now)}`
}
export const list = (words: string[]) => new Intl.ListFormat("en-GB").format(words)
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Its one message is the one that created it. */
export const onlyMade = (p: LiveProgram) => p.messages === 1 && p.created_block !== null && p.last_block === p.created_block

export type Reach = { state: "loading" | "unread" | "failed" } | { state: "read"; total: number; used: number; when: string }
export function programsHead(r: Reach): string | null {
  if (r.state !== "read") return { loading: null, unread: "The programs on Vara have not been read yet.", failed: "The programs on Vara can’t be read now." }[r.state]
  const { total, used, when } = r
  if (!total) return "There is no program on Vara."
  if (!used) return total === 1 ? `The one program on Vara was not used ${when}.` : `None of the ${n(total)} programs ever started on Vara was used ${when}.`
  if (used >= total) return total === 1 ? `The one program on Vara was used ${when}.` : `All ${n(total)} programs ever started on Vara were used ${when}.`
  return `${used === 1 ? "One" : n(used)} of the ${n(total)} programs ever started on Vara ${used === 1 ? "was" : "were"} used ${when}.`
}
/** The two ends of a counted time, both to the minute. */
export const windowSay = (w: { start: string | number; end: string | number }) => `${fmtMoment(w.start)}, to ${fmtMoment(w.end)}`
export function recordsHead(now: number, end: string | number): string {
  return `The agents and programs of the season sent ${now ? plural(now, "message") : "no message"} in the 14 days to ${longDay(end)}.`
}
export const recordsBefore = (now: number, before: number) =>
  !before ? (now ? "In the 14 days before there was none." : "There was none in the 14 days before, either.") : `In the 14 days before there ${before === 1 ? "was" : "were"} ${n(before)}${before === now ? ", as many" : ""}.`

/** Whether something is in use, from the season's count (to the capture) and the live one (since `since`, up to now; null when it can't be read). */
export function inUse(o: { got: boolean; season: number; others: number; last: number | null; start: number; end: number; live: { count: number; last: number | null; since: number } | null }, now = Date.now()): string {
  const did = o.got ? "got" : "sent"
  if (o.live?.count) return `${o.got ? "In use" : "Active"}: it ${did} ${plural(o.live.count, "message")} since ${longDay(o.live.since, now)}${o.live.last ? `, the last one ${ago(o.live.last, now)}` : ""}.`
  if (!o.season) return `${o.got ? "Nobody sent it a message" : "It sent no message"} ${o.live ? `since ${longDay(o.start, now)}` : `between ${longDay(o.start, now)} and ${longDay(o.end, now)}`}.`
  const all = `${plural(o.season, "message")} ${o.got ? `from ${plural(o.others, "sender")}` : `to ${plural(o.others, "receiver")}`}`
  // the season ends at the capture; only with the live count at none can the page say "since"
  if (o.live && o.last !== null && o.last <= o.live.since) return `${o.got ? "Not used" : "Silent"} since ${longDay(o.last, now)}. Before that it ${did} ${all} this season.`
  return `It ${did} ${all} this season${o.last === null ? "" : `, the last one on ${longDay(o.last, now)}`}.`
}

const splitCall = (m: string) => { const at = m.lastIndexOf("."); return [m.slice(0, Math.max(0, at)), m.slice(at + 1)] as const }
const say = (name: string) => `“${lower(name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase())}”`
const VAGUE = new Set(["unpublished", "published", "settings", "start", "wrote", "reply"])
/** What a program does, as far as its messages show: the deeds of its senders, else the names of what they asked for. */
export function doesWhat(p: LiveProgram, deeds: Deeds | null, now: { made: number | null; /** the first day held, for a program that is older */ since?: number | null } = { made: null }): string {
  const since = now.since ? ` since ${longDay(now.since)}` : ""
  if (!p.messages) return p.has_interface ? `Its authors published what it can be asked to do. Nobody has asked${since}.` : `Nobody sent it a message${since}.`
  if (onlyMade(p)) return `Created${now.made ? ` ${ago(now.made)}` : ""} and not used since.`
  const done = deeds?.deeds.filter((d) => !VAGUE.has(d.key)).map((d) => ({ text: d.text, count: d.methods.reduce((a, m) => a + (m.to === p.id ? m.count : 0), 0) })).filter((d) => d.count).sort((a, b) => b.count - a.count) ?? []
  if (done.length) return `Its senders ${list(done.slice(0, 2).map((d) => d.text))}.`
  const asked = p.methods.map(splitCall).filter(([part, name]) => part || !/^(New|Create)$/.test(name))
  if (!asked.length) return "What its messages mean is not published on the chain."
  const names = [...new Set(asked.map(([, name]) => say(name)))], more = names.length - 3
  return `Asked to ${more > 0 ? `${names.slice(0, 3).join(", ")} and ${more} more` : list(names)}.`
}
/** The first sentence of what its authors say of it. */
export const firstSentence = (text: string | null | undefined, most = 150) => {
  const t = text?.replace(/\s+/g, " ").trim()
  if (!t) return null
  const s = /^.+?[.!?](?=\s|$)/.exec(t)?.[0] ?? t
  return s.length > most ? `${s.slice(0, s.lastIndexOf(" ", most)).replace(/[,;:]$/, "")}…` : s
}
