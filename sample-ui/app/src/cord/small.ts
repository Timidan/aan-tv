// Two panels made by hand: one message with its steps, and what hangs waiting.
import { rope, type End } from "./rope"
import { AWAY as far, braid, capOf, loop, type Cord, type Panel, type Socket, type Theme, spot } from "./scene"
import type { LiveMessage, LiveMessageDetail, WaitingList } from "@/lib/live-types"
import { shortId as short } from "@/lib/live"
import type { Day, Kind } from "./scene"

const socket = (id: string, name: string | null, kind: Kind, x: number, y: number, hh: number, side: Socket["side"], sent: number, got: number, n = 1): Socket => { const l = loop(x, y, hh + (n - 1) * 14, hh, kind); return { key: id + x, id, name, kind, sent, got, x, y, hw: hh + (n - 1) * 14, hh, side, jacks: [{ x, y }], spare: { x, y }, loop: l.p, loopLen: l.len } }
/** Not failed: the cord runs across and the steps are beads on it. Failed: it hangs from its sender, its plug in the air, and the steps are read down it. */
export function one(m: LiveMessageDetail, w: number, t: Theme, d: Day): { panel: Panel; beside: boolean; at: number[] } {
  const phone = w < 1000, bad = m.outcome === "failed" || m.outcome === "not_run", n = Math.min(m.steps.length, 14), gap = 40, r = phone ? 9 : bad ? 12 : 14, x0 = phone ? 60 : bad ? 300 : 320, hh = phone ? 26 : 34, y = phone ? -86 : -80
  const h = bad ? Math.round((phone ? 150 : 210) + n * (phone ? 20 : gap)) + 40 : phone ? 220 : 250, z = capOf(r)[1] * .5
  const kind = (id: string): Kind => d.kind.get(id) ?? (id === m.to && m.entry !== "sent" ? "program" : id === m.from && m.entry === "sent" ? "program" : "wallet")
  const A = socket(m.from, d.name.get(m.from) ?? null, kind(m.from), x0, y, hh, "left", 0, 0), B = socket(m.to, d.name.get(m.to) ?? null, kind(m.to), w - x0, y, hh, "right", 0, 0)
  A.note = phone ? "" : kind(m.from) === "program" ? "Program" : "Wallet"; B.note = phone ? "" : kind(m.to) === "program" ? "Program" : "Wallet"
  const lay = m.outcome === "sent" || m.outcome === "queued" || m.outcome === "waiting", L = n * (phone ? 20 : gap) + 96
  const a: End = { x: x0, y, z }, b: End = bad ? { x: x0 + 90, y: y - L * .9, z: 40, free: true } : lay ? { x: w - x0, y: y - hh - 44, z: 11, lay: true } : { x: w - x0, y, z }
  const steps = m.steps.map((s, i) => ({ ...m, id: m.id + i, ts: s.ts, method: s.label, reason: s.detail, block: s.block }) as LiveMessage), D = Math.hypot(a.x - b.x, a.y - b.y)
  const cord: Cord = { key: "one", from: m.from, to: m.to, rope: rope(a, b, r, bad ? L : D * 1.045 + 10, 90), look: braid(m.from, t), messages: steps, stops: steps.map((x) => ({ ts: x.ts, count: 1, failed: 0, from: m.from, to: m.to, a: x.block, b: x.block, m: x })), beads: steps.map((_, i) => (i + .5) / steps.length), end: m.outcome, home: [{ ...a }, { ...b }], r, len: bad ? L : D * 1.045 + 10, dim: 0 }
  return { panel: { w, h, sockets: [A, B], cords: [cord], t0: d.from, t1: d.to, bumps: [], seams: [], rest: far, ties: [], form: "cross", left: 0 }, beside: bad, at: cord.beads.map((u) => -y + 8 + spot(cord, u) * L - 20) }
}

export interface Tag { key: string; x: number; y: number; block: number; ts: number; text: string; href: string }
/** What closes at a block hangs in the order it closes, a cord each, with the block on its tag. Alike ones at one block share a tag. */
export function hanging(items: WaitingList["items"], w: number, t: Theme): { panel: Panel; tags: Tag[] } {
  const phone = w < 1000, closing = items.filter((x) => x.until_ts && x.until_block).sort((a, b) => a.until_block! - b.until_block!), groups: (typeof closing)[] = []
  for (const x of closing) { const g = groups.at(-1); if (g && g[0].kind === x.kind && x.kind === "mailbox") g.push(x); else groups.push([x]) }
  const shown = groups.slice(0, 9), n = shown.length, tags: Tag[] = [], sockets: Socket[] = [], cords: Cord[] = []
  const pad = phone ? 16 : 64, tw = phone ? 168 : (w - pad * 2) / n
  shown.forEach((g, i) => {
    const x0 = g[0], x = phone ? 46 : pad + tw * (i + .5), y = phone ? -(46 + i * 160) : -74, drop = phone ? 0 : 60 + (i % 3) * 118, who = x0.who ?? x0.key, r = 5 + Math.min(6, g.length * .8), z = capOf(r)[1] * .5
    sockets.push(socket(who, null, "wallet", x, y, 21, "mid", 0, 0)); sockets.at(-1)!.name = " "; sockets.at(-1)!.note = " "
    const a: End = { x, y, z }, b: End = phone ? { x: 122, y: y + 22, z: 8 } : { x: x + 4, y: y - 110 - drop, z: 12, free: true }
    cords.push({ key: x0.key, from: who, to: null, rope: rope(a, b, phone ? Math.min(r, 7) : r, phone ? 104 : 120 + drop, 0), look: braid(who, t), messages: [], stops: [], beads: [], end: "waiting", home: [{ ...a }, { ...b }], r: phone ? Math.min(r, 7) : r, len: phone ? 104 : 120 + drop, dim: 0 })
    tags.push({ key: x0.key, x: phone ? 104 : x - 69, y: phone ? -y - 36 : 74 + 104 + drop, block: x0.until_block!, ts: x0.until_ts!, text: g.length > 1 ? `${g.length} unread messages from programs. The first closes here` : x0.title.replace(/0x[0-9a-f]{20,}/g, short).replace(/\s(VARA|from)/g, " $1"), href: x0.href })
  })
  return { panel: { w, h: phone ? n * 160 + 10 : 640, sockets, cords, t0: 0, t1: 1, bumps: [], seams: [], rest: far, ties: [], form: "cross", left: 0 }, tags }
}
