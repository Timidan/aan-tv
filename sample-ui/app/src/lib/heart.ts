/* What moves on every page: the newest block, and a clock that beats once a second. */
import { useSyncExternalStore } from "react"
import { fetchJson } from "./api"

export interface Head { block: number; ts: number }

let head: Head | null = null, heard = 0, others = 0, own: EventSource | undefined, asking: ReturnType<typeof setInterval> | undefined
const ears = new Set<() => void>()

export function hear(next: Head) {
  heard = Date.now()
  if (head && next.block <= head.block) return
  head = next
  for (const f of ears) f()
}
const ask = () => { if (!document.hidden && Date.now() - heard > 15_000) void fetchJson<{ head: number | null; head_ts: number | null }>("/v1/live/status").then((s) => { if (s.head && s.head_ts) hear({ block: s.head, ts: s.head_ts }) }, () => {}) }

/** One stream is enough for a tab: this one is open while somebody listens, the tab is in sight and no page holds a stream of its own. */
function tune() {
  const want = ears.size > 0 && !others && !document.hidden
  if (!want) { own?.close(); own = undefined } else if (!own) {
    own = new EventSource("/v1/live/stream")
    own.addEventListener("head", (e) => hear(JSON.parse((e as MessageEvent).data) as Head))
    own.addEventListener("message", () => dispatchEvent(new Event("aan:message")))
  }
}
/** A page that opens a stream says so, and hands its blocks to `hear`. */
export function along() { others++; tune(); return () => { others--; tune() } }

export function onHead(f: () => void) {
  ears.add(f)
  if (ears.size === 1) { ask(); asking = setInterval(ask, 20_000); document.addEventListener("visibilitychange", tune) }
  tune()
  return () => { ears.delete(f); if (!ears.size) { clearInterval(asking); document.removeEventListener("visibilitychange", tune) } tune() }
}
/** The newest finished block that the server knows of. */
export const useHead = () => useSyncExternalStore(onHead, () => head)

let now = Date.now(), beat: ReturnType<typeof setInterval> | undefined
const beats = new Set<() => void>()
/** The time, the same for everything that is drawn within a second. */
export const time = () => (Math.abs(Date.now() - now) >= 1000 ? (now = Date.now()) : now)
function onBeat(f: () => void) {
  beats.add(f)
  beat ??= setInterval(() => { if (!document.hidden) { now = Date.now(); for (const g of beats) g() } }, 1000)
  return () => { beats.delete(f); if (!beats.size) { clearInterval(beat); beat = undefined } }
}
/** Words that depend on the time. They are drawn again only when they change. */
export const useTold = (say: (now: number) => string) => useSyncExternalStore(onBeat, () => say(time()))
