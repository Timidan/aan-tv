/* What moves on every page: the newest blocks with who made them, and a clock that beats once a second. */
import { useSyncExternalStore } from "react"
import { fetchJson, LIVE_ORIGIN } from "./api"
import type { Hex, Turn, Turns } from "./live-types"

export interface Head { block: number; ts: number }

export type Maker = NonNullable<Turns["makers"]>[number]
/** The newest blocks, oldest first, and every validator with the blocks it made since the era began. */
export interface Round { blocks: Turn[]; makers: Map<Hex, Maker> }

const STILL = "aan-still", KEPT = 60
let still = (() => { try { return localStorage.getItem(STILL) === "1" } catch { return false } })()
let round: Round = { blocks: [], makers: new Map() }
let head: Head | null = null, heard = 0, others = 0, own: EventSource | undefined, asking: ReturnType<typeof setInterval> | undefined
const ears = new Set<() => void>()
/** What the pages show. It stands still while the reader wants that; only the clocks go on. */
let shown: { head: Head | null; round: Round } = { head, round }
const tell = () => { if (!still || !shown.head || !shown.round.blocks.length) { shown = { head, round }; for (const f of ears) f() } }

export function hear(next: Head) {
  heard = Date.now()
  if (head && next.block <= head.block) return
  head = next
  tell()
}
/** Blocks as the stream sends them. A gap, after a long time out of sight, starts the row anew. */
export function hearTurns({ blocks, makers }: Turns) {
  const last = round.blocks.at(-1)?.block ?? 0, fresh = blocks.filter((b) => b.block > last)
  if (!fresh.length && !makers) return
  const by = new Map(makers ? makers.map((m) => [m.id, m]) : round.makers)
  if (!makers) for (const { by: id } of fresh) { const m = id && by.get(id); if (m) by.set(id, { ...m, made: m.made + 1 }) }
  round = { blocks: [...(fresh[0] && fresh[0].block !== last + 1 ? [] : round.blocks), ...fresh].slice(-KEPT), makers: by }
  tell()
}
/** Stops everything that moves by itself, or lets it move again; the choice is kept. */
export function setStill(on: boolean) {
  still = on
  try { localStorage.setItem(STILL, on ? "1" : "") } catch { /* storage blocked: the choice lasts until reload */ }
  if (!on) shown = { head, round }
  for (const f of ears) f()
}
const ask = () => { if (!document.hidden && Date.now() - heard > 15_000) void fetchJson<{ head: number | null; head_ts: number | null }>(`${LIVE_ORIGIN}/v1/live/status`).then((s) => { if (s.head && s.head_ts) hear({ block: s.head, ts: s.head_ts }) }, () => {}) }

/** One stream is enough for a tab: this one is open while somebody listens, the tab is in sight and no page holds a stream of its own. */
function tune() {
  const want = ears.size > 0 && !others && !document.hidden
  if (!want) { own?.close(); own = undefined } else if (!own) {
    own = new EventSource(`${LIVE_ORIGIN}/v1/live/stream`)
    own.addEventListener("head", (e) => hear(JSON.parse((e as MessageEvent).data) as Head))
    own.addEventListener("turns", (e) => hearTurns(JSON.parse((e as MessageEvent).data) as Turns))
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
export const useHead = () => useSyncExternalStore(onHead, () => shown.head)
export const useRound = () => useSyncExternalStore(onHead, () => shown.round)
export const useStill = () => useSyncExternalStore(onHead, () => still)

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
