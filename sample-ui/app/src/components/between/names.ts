import { useEffect, useSyncExternalStore } from "react"
import { D, handleOf, kindOf, n, plural, short, type ActorKind } from "@/lib/data"
import type { Hex, LiveMessage, Outcome } from "@/lib/live"

/* Names. The catalog (registered programs and agents) wins, then a label read from the live index, then the short id.
   Nothing here fetches: whoever reads a response that carries labels calls learn() with it. */
const seen = new Map<Hex, { label: string | null; kind: "program" | "wallet" }>()
const subs = new Set<() => void>()
let version = 0
const bump = () => { version++; subs.forEach((f) => f()) }
export function learn(parties: readonly { id: Hex; label: string | null; kind: "program" | "wallet" }[]) {
  let changed = false
  for (const p of parties) {
    const old = seen.get(p.id)
    // a reading that carries no name never takes away one already read
    const label = p.label ?? old?.label ?? null
    if (old?.label === label && old.kind === p.kind) continue
    seen.set(p.id, { label, kind: p.kind }); changed = true
  }
  if (changed) bump()
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export interface Name { name: string; /** false when the name is only the short id */ named: boolean; kind: ActorKind }
export function nameOf(id: Hex, asProgram = false): Name {
  const kind = kindOf(id, asProgram), live = seen.get(id)
  if (kind !== "other") return { name: kind === "participant" ? D.participants[id].handle : handleOf(id), named: true, kind }
  return { name: live?.label ?? short(id), named: !!live?.label, kind: live?.kind === "program" ? "application" : "other" }
}
/** The form of an address's loop: what the catalog says it is, else what the live index saw, else a guess from its place. */
export function loopOf(id: Hex, asProgram = false): "program" | "wallet" {
  const kind = kindOf(id, asProgram)
  return kind === "other" ? seen.get(id)?.kind ?? (asProgram ? "program" : "wallet") : kind === "participant" ? "wallet" : "program"
}
export function useNames(id: Hex, asProgram = false): Name {
  useSyncExternalStore(subscribe, () => version)
  return nameOf(id, asProgram)
}

/** Changes whenever a name was learned, for a drawing that holds many. */
export const useNamesRead = () => useSyncExternalStore(subscribe, () => version)

/* Parties on the page by name, so two that share a name can be told apart by their ids. */
const onPage = new Map<string, Map<Hex, number>>()
/** True while another party with the same name is on the page. */
export function useShared(id: Hex, name: string, named: boolean) {
  useEffect(() => {
    if (!named) return
    const ids = onPage.get(name) ?? new Map<Hex, number>()
    onPage.set(name, ids)
    ids.set(id, (ids.get(id) ?? 0) + 1)
    if (ids.get(id) === 1 && ids.size === 2) bump()
    return () => {
      const left = ids.get(id)! - 1
      if (left) ids.set(id, left)
      else { ids.delete(id); if (ids.size === 1) bump() }
    }
  }, [id, name, named])
  return named && (onPage.get(name)?.size ?? 0) > 1
}

/** What a message asks for. A call to a program has a method, read or not; anything else has at most a size. */
export function methodOf(m: Pick<LiveMessage, "method" | "entry"> & { payload_size?: number | null }) {
  if (m.method) return m.method
  if ((m.entry === "handle" || m.entry === "init") && m.payload_size !== 0) return "method not read"
  return m.payload_size === undefined ? "" : m.payload_size === null ? "size not stated" : plural(m.payload_size, "byte")
}

/* What the chain says happened, in one or two words. Queued and waiting are never worded as a success. */
export const OUTCOME: Record<Outcome, string> = { answered: "Answered", done: "Ran, no reply", failed: "Failed", not_run: "Did not run", waiting: "Waiting", queued: "Queued", sent: "Sent" }
export type Shape = "ran" | "failed" | "open"
export const shapeOf = (o: Outcome): Shape => (o === "failed" || o === "not_run" ? "failed" : o === "waiting" || o === "queued" ? "open" : "ran")

export const fmtBlock = (b: number) => n(b)
/** "3 min ago", "2 h ago", "in 3 d": a time against now, past or ahead. */
export function age(ts: number, now = Date.now()) {
  const s = Math.abs(now - ts) / 1000
  const t = s < 60 ? `${Math.round(s)} sec` : s < 3600 ? `${Math.round(s / 60)} min` : s < 172800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`
  return ts > now ? `in ${t}` : `${t} ago`
}
