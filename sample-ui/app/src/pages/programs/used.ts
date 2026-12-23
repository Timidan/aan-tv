import type { Hex, LiveProgram, Pairs } from "@/lib/live"
import { onlyMade } from "./heads"

const PARTS = 30
/** How a program was used in the time read: messages, different senders and failures, with the messages over time. */
export interface Use { count: number; from: number; failed: number; bins: (number | null)[] }
export function uses(p: Pairs) {
  const by = new Map<Hex, Use>(), group = Math.ceil(p.bins.length / PARTS)
  const unread = Array.from({ length: Math.ceil(p.bins.length / group) }, (_, i) => { const a = p.bins[i * group], z = p.bins[Math.min(p.bins.length, (i + 1) * group) - 1]; return !p.read.some((r) => r.from_block <= z.to_block && r.to_block >= a.from_block) })
  for (const x of p.pairs) {
    const one = by.get(x.to) ?? { count: 0, from: 0, failed: 0, bins: unread.map((gap) => (gap ? null : 0)) }
    one.count += x.count; one.from++; one.failed += x.failed
    for (const [i, c] of x.bins) { const at = Math.floor(i / group); one.bins[at] = (one.bins[at] ?? 0) + c }
    by.set(x.to, one)
  }
  return by
}
/** The programs in use, the most messages first; null until both are read. The message that created a program is no use of it. */
export function inUse(use: Map<Hex, Use> | null, programs: readonly LiveProgram[] | undefined) {
  if (!use || !programs) return null
  return programs.flatMap((program) => { const u = use.get(program.id); return u && !onlyMade(program) ? [{ ...u, id: program.id, program }] : [] }).sort((a, b) => b.count - a.count)
}
/** What `inUse` needs besides the pairs. */
export const USED = "/programs?active=1&limit=200"
