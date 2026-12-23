// What /v1/live/pairs says, as flows for a panel: the whole of it, or only some of its bins.
import type { Pairs } from "@/lib/live-types"
import type { Flow, Stop } from "./scene"

/** `bins` is the first and last place in `p.bins` to count, `skip` an address to leave out. */
export function flowsFrom(p: Pairs, bins: [number, number] = [0, p.bins.length - 1], skip?: string | null): Flow[] {
  const all = bins[0] === 0 && bins[1] === p.bins.length - 1, out: Flow[] = [], few = Math.ceil((bins[1] - bins[0] + 1) / 30) // thirty beads a cord at most
  for (const x of p.pairs) {
    if (skip && (x.from === skip || x.to === skip)) continue
    const some = x.bins.filter(([i]) => i >= bins[0] && i <= bins[1]); if (!some.length) continue
    const count = some.reduce((a, b) => a + b[1], 0), failed = some.reduce((a, b) => a + b[2], 0)
    // how the rest ended is known for the whole stretch only, so a part of it takes the same share
    const share = all ? 1 : count / x.count
    out.push({ from: x.from, to: x.to, count, failed, answered: Math.ceil(x.answered * share), open: Math.ceil(x.open * share),
      stops: beads(p, x, some, bins[0], few) })
  }
  return out.sort((a, b) => b.count - a.count)
}
function beads(p: Pairs, x: Pairs["pairs"][number], some: [number, number, number][], first: number, few: number): Stop[] {
  const by = new Map<number, Stop>()
  for (const [i, n, bad] of some) {
    const k = Math.floor((i - first) / few), a = first + k * few, z = Math.min(p.bins.length - 1, a + few - 1), s = by.get(k)
    if (s) { s.count += n; s.failed += bad } else by.set(k, { ts: p.bins[a].from_ts, te: p.bins[z].to_ts, count: n, failed: bad, from: x.from, to: x.to, a: p.bins[a].from_block, b: p.bins[z].to_block })
  }
  return [...by.values()].reverse()
}
/** Which parts of the stretch nobody has read, by bin. */
export const unread = (p: Pairs) => p.bins.map((b) => !p.read.some((r) => r.from_block <= b.to_block && r.to_block >= b.from_block))
