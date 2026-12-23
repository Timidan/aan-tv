// Turns addresses and messages into a panel: where each socket sits, which cord runs where, how it hangs.
import type { V3, Tube, Part, Look } from "./gl"
import { unit } from "./gl"
import { N, rope, at, type Rope, type End, type Bump, type Tie } from "./rope"
import { n, plural } from "@/lib/data"
import type { LiveMessage, Outcome } from "@/lib/live-types"

export type Kind = "program" | "wallet"
/** What a panel is built from: messages of one stretch of time, and what is known of their addresses. */
export interface Day { from: number; to: number; messages: LiveMessage[]; kind: Map<string, Kind>; name: Map<string, string> }

const hex = (h: string): V3 => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as V3
export type Theme = "light" | "dark"
export const PAINT: Record<Theme, { ground: string; ink: string; sheet: string; bead: string; metal: string; lead: string; tracer: string; deep: string[]; pale: string[] }> = {
  light: { ground: "#f3f4f4", ink: "#141817", sheet: "#ffffff", bead: "#ffc400", metal: "#d3d8d6", lead: "#ffc400", tracer: "#141817",
    deep: ["#151a19", "#2f3635", "#565f5c", "#1f2524", "#7a8481", "#101414", "#3e4644", "#97a09d", "#262c2b", "#68716e", "#151a19"], pale: ["#ffffff", "#e6eae8", "#c9d0cd", "#f3f5f4", "#aeb7b3", "#dde2e0"] },
  dark: { ground: "#0a0c0b", ink: "#ebefed", sheet: "#141716", bead: "#ffc61a", metal: "#9aa19e", lead: "#ffc61a", tracer: "#0a0c0b",
    deep: ["#e9eeec", "#b9c0bd", "#8b9390", "#f7faf9", "#6a716e", "#d2d8d5", "#a2aaa7", "#575e5b", "#e9eeec", "#7d8582", "#c6ccca"], pale: ["#121514", "#262a29", "#3a403e", "#1b1f1e", "#4b514f", "#2f3533"] },
}
export const look = (t: Theme, ground?: string): Look => ({ ground: hex(ground ?? PAINT[t].ground), ink: hex(PAINT[t].ink), dark: t === "dark" })

/** An address's own cord: two colours and a weave, from its id. The same id gives the same cord on every page. */
export function braid(id: string, t: Theme): { a: V3; b: V3; weave: number; css: [string, string] } {
  let h = 77355; for (let i = 2; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0
  h ^= h >>> 16; h = Math.imul(h >>> 0, 0x45d9f3b) >>> 0; h = (h ^ (h >>> 15)) >>> 0; const P = PAINT[t], a = P.deep[h % 11], b = P.pale[(h >>> 5) % 6]
  return { a: hex(a), b: hex(b), weave: (h >>> 11) % 7, css: [a, b] }
}
/** Thickness is the number of messages, on one log scale everywhere: 1 is 3.5, 250 is 9.5. It stops where a socket can hold no more. */
export const ringOf = (n: number) => Math.min(13.5, 2.6 + .86 * Math.log2(1 + n))

/** One moment on a cord: a message, or everything between two addresses in a short stretch. */
export interface Stop { ts: number; count: number; failed: number; from: string; to: string; a: number; b: number; /** When it ends, for more than a moment. */ te?: number; m?: LiveMessage }
export interface Flow { from: string; to: string; count: number; answered: number; failed: number; open: number; stops: Stop[] }
export interface Box { x: number; y: number; hw: number; hh: number }
export interface Socket extends Box { key: string; id: string; kind: Kind; name: string | null; sent: number; got: number; side: "left" | "mid" | "right"; jacks: { x: number; y: number }[]; spare: { x: number; y: number }; loop: Float32Array; loopLen: number; note?: string; /** Addresses gathered in this one loop. */ more?: number; /** Where it is drawn now; x, y, hw, hh are where it belongs. */ now?: Box & { grow: number } }
export interface Cord { key: string; from: string | null; to: string | null; rope: Rope; look: ReturnType<typeof braid>; messages: LiveMessage[]; stops: Stop[]; beads: number[]; big?: number[]; end: Outcome; home: [End, End]; r: number; len: number; lead?: boolean; dim: number; /** Runs from or to a gathered loop. */ tied?: boolean }
export interface Panel { w: number; h: number; t0: number; t1: number; sockets: Socket[]; cords: Cord[]; bumps: Bump[]; seams: number[]; rest: [End, End]; ties: Tie[]; form: "cross" | "rows"; left: number }

export const capOf = (r: number): [number, number] => [7 + r * .62, 9 + r * .9]
const LOOP = 4.6
/** A loop of the address's cord laid round its sockets: rounded for a wallet, square for a program. */
export function loop(x: number, y: number, hw: number, hh: number, kind: Kind): { p: Float32Array; len: number } {
  const s = Math.min(hw, hh), r = kind === "program" ? s * .42 : s, L = hw - r, T = hh - r, pts: [number, number][] = []
  const arc = (cx: number, cy: number, from: number) => { for (let i = 0; i < 5; i++) { const a = from - i / 4 * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]) } }
  const run = (a: [number, number], b: [number, number], n: number) => { for (let i = 1; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / (n + 1), a[1] + (b[1] - a[1]) * i / (n + 1)]) }
  // clockwise from the middle of the foot, where the two ends meet
  const side = Math.min(3, Math.round(8 * T / (2 * T + L + .01))), top = 8 - 2 * side
  pts.push([0, -hh], [-L * .5, -hh]); arc(-L, -T, -Math.PI / 2); run([-hw, -T], [-hw, T], side); arc(-L, T, Math.PI); run([-L, hh], [L, hh], top); arc(L, T, Math.PI / 2); run([hw, T], [hw, -T], side); arc(L, -T, 0); pts.push([L * .5, -hh], [0, -hh])
  const p = new Float32Array(N * 3); let len = 0
  for (let i = 0; i < N; i++) { const q = pts[i]; p.set([x + q[0], y + q[1], LOOP * .55], i * 3); if (i) len += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]) }
  return { p, len }
}
export const loopTube = (s: { loop: Float32Array; loopLen: number }, b: ReturnType<typeof braid>, dim = 0, r = LOOP): Tube => ({ p: s.loop, len: s.loopLen, r, a: b.a, b: b.b, weave: b.weave, dim, closed: true })
/** Cord that belongs to no single address: undyed, for what is gathered. */
export const plain = (t: Theme): ReturnType<typeof braid> => { const [a, b] = t === "light" ? ["#68716e", "#e6eae8"] : ["#8b9390", "#262a29"]; return { a: hex(a), b: hex(b), weave: 1, css: [a, b] } }
export const lookOf = (id: string, t: Theme) => (id.startsWith("more") ? plain(t) : braid(id, t))

/** Messages as flows, one for each sender and recipient. */
export function flowsOf(messages: readonly LiveMessage[]): Flow[] {
  const by = new Map<string, Flow>()
  for (const m of messages) {
    const k = m.from + m.to, bad = m.outcome === "failed" || m.outcome === "not_run"; let f = by.get(k)
    if (!f) by.set(k, f = { from: m.from, to: m.to, count: 0, answered: 0, failed: 0, open: 0, stops: [] })
    f.count++; if (bad) f.failed++; else if (m.outcome === "answered") f.answered++; else if (m.outcome === "waiting" || m.outcome === "queued") f.open++
    f.stops.push({ ts: m.ts, count: 1, failed: bad ? 1 : 0, from: m.from, to: m.to, a: m.block, b: m.block, m })
  }
  return [...by.values()].sort((a, b) => b.count - a.count)
}

export interface Lay {
  w: number; theme: Theme; from: number; to: number; kind: (id: string) => Kind; name: (id: string) => string | null
  /** Addresses that must be on it, and which turn of the rest to show. */
  keep?: (string | null | undefined)[]; turn?: number; form?: "cross" | "rows"; was?: Panel | null
  /** No resting place for the reader's cord. */ bare?: boolean
}
export function build(day: Day, w: number, t: Theme, extra: string[] = []): Panel {
  return lay(flowsOf(day.messages), { w, theme: t, from: day.from, to: day.to, kind: (id) => day.kind.get(id) ?? "wallet", name: (id) => day.name.get(id) ?? null, keep: extra })
}

/** The most messages first, but what the reader asked for before all, and what failed soon after the five busiest. */
const rank = (flows: Flow[], keep: Set<string>) => {
  const mine = (f: Flow) => +keep.has(f.from) + +keep.has(f.to), all = [...flows].sort((a, b) => b.count - a.count), five = new Set(all.slice(0, 5))
  const place = (f: Flow) => (keep.size && mine(f) ? 3 + mine(f) : five.has(f) ? 2 : f.failed ? 1 : 0)
  return all.sort((a, b) => place(b) - place(a) || (place(a) === 1 ? b.failed - a.failed : 0) || b.count - a.count)
}
/** Which of the flows this turn shows, never more loops than there is room for. */
function choose(flows: Flow[], keep: Set<string>, room: number, turn: number) {
  const all = new Set(flows.flatMap((f) => [f.from, f.to])), order = rank(flows, keep), seen = new Set<string>(); for (const k of keep) all.add(k)
  if (all.size <= room) return { ids: [...all], left: 0 }
  let ids = new Set<string>(keep)
  for (let k = 0; ; k++) {
    for (const f of order) { const add = [f.from, f.to].filter((x, i, a) => !ids.has(x) && a.indexOf(x) === i); if (add.some((x) => !seen.has(x)) && ids.size + add.length <= room - 2) for (const x of add) ids.add(x) }
    for (const x of ids) seen.add(x)
    if (k >= turn || seen.size >= all.size) return { ids: [...ids], left: all.size - seen.size }
    ids = new Set(keep)
  }
}

/** How most of a flow ended, leaving out what failed. */
const endOf = (f: Flow, o: Lay): Outcome => (f.answered ? "answered" : f.open && f.open === f.count - f.failed ? "waiting" : o.kind(f.to) === "program" ? "done" : "sent")
interface Edge { key: string; from: string; to: string; count: number; end: Outcome; stops: Stop[]; tied?: boolean }
const LEFT = "more-left", RIGHT = "more-right"

export function lay(flows: Flow[], o: Lay): Panel {
  const phone = o.w < 700
  return o.form === "rows" ? rows(flows, o) : cross(flows, o, phone)
}

/** Every loop stands in one of two columns, picked so that cords run between them and never along one, in the order that crosses least. Names stand outside the columns, where no cord goes. */
function cross(flows: Flow[], o: Lay, phone: boolean): Panel {
  const keep = new Set(o.keep?.filter((x): x is string => !!x)), { ids, left: rest } = choose(flows, keep, phone ? 8 : 14, o.turn ?? 0), on = new Set(ids)
  const sum = new Map<string, { sent: number; got: number }>(), of = (id: string) => { let c = sum.get(id); if (!c) sum.set(id, c = { sent: 0, got: 0 }); return c }
  for (const f of flows) { of(f.from).sent += f.count; of(f.to).got += f.count }
  const edges: Edge[] = [], loose = new Map<string, Edge>(), hang = (at: string, f: Flow) => { let e = loose.get(at); if (!e) loose.set(at, e = { key: at + "!", from: at, to: "", count: 0, end: "failed", stops: [] }); e.count += f.failed; for (const s of f.stops) if (s.failed) e.stops.push({ ...s, count: s.failed }) }
  const bundle = new Map<string, Edge>()
  for (const f of flows) {
    const a = on.has(f.from), b = on.has(f.to), fine = f.count - f.failed
    if (f.failed) hang(a ? f.from : LEFT, f)
    if (!fine) continue
    if (a && b) edges.push({ key: f.from + ">" + f.to, from: f.from, to: f.to, count: fine, end: endOf(f, o), stops: f.stops.filter((s) => s.count > s.failed).map((s) => (s.failed ? { ...s, count: s.count - s.failed, failed: 0 } : s)) })
    else { const from = a ? f.from : LEFT, to = b ? f.to : RIGHT, key = from + ">" + to, e = bundle.get(key) ?? { key, from, to, count: 0, end: "answered" as Outcome, stops: [], tied: true }; e.count += fine; bundle.set(key, e) }
  }
  for (const e of loose.values()) e.stops.sort((a, b) => a.ts - b.ts)

  // sides: cords across, senders on the left where there is a choice
  const n = ids.length, ix = new Map(ids.map((id, i) => [id, i])), w = edges.filter((e) => e.from !== e.to).map((e) => [ix.get(e.from)!, ix.get(e.to)!, 1 + Math.log2(1 + e.count) / 4] as const)
  const was = new Map(o.was?.form === "cross" ? o.was.sockets.map((s) => [s.id, s]) : []), wasSide = ids.map((id) => was.get(id)?.side)
  let best = -1e9, mask = 0
  for (let m = 0; m < 1 << n; m++) { // bit set: right
    let s = 0, c = 0; for (let i = 0; i < n; i++) { const r = m >> i & 1; c += r; if (wasSide[i]) s += (wasSide[i] === "right") === !!r ? 1.2 : 0 }
    s -= Math.max(0, Math.abs(n - 2 * c) - 1) * .9
    for (const [a, b, v] of w) { const p = m >> a & 1, q = m >> b & 1; s += p === q ? -24 * v : p ? -v : v }
    if (s > best) { best = s; mask = m }
  }
  const cols: [string[], string[]] = [[], []], busy = (id: string) => of(id).sent + of(id).got
  ids.forEach((id, i) => cols[mask >> i & 1].push(id))
  // what is gathered: one long loop a side at the foot, and its cords tied together where they leave it
  const hidden = [...sum].filter(([id]) => !on.has(id)), senders = hidden.filter(([, c]) => c.sent), getters = hidden.filter(([, c]) => c.got), right = (id: string) => id === RIGHT || (id !== LEFT && !!(mask >> ix.get(id)! & 1))
  const run = [...bundle.values()].filter((e) => !right(e.from) && right(e.to)).sort((a, b) => b.count - a.count), some = [...run.filter((e) => e.from === LEFT).slice(0, phone ? 1 : 2), ...run.filter((e) => e.from !== LEFT).slice(0, phone ? 1 : 2)]
  edges.push(...some)

  // order: as it was, or the busiest on top, then swap while fewer cords cross
  for (const c of cols) c.sort((a, b) => (was.has(a) && was.has(b) ? was.get(b)!.y - was.get(a)!.y : 0) || busy(b) - busy(a))
  const place = new Map<string, number>(), put = () => { cols.forEach((c) => c.forEach((id, i) => place.set(id, i))); place.set(LEFT, 99).set(RIGHT, 99) }
  const lines = edges.filter((e) => e.from !== e.to).map((e) => { const a = right(e.from), b = right(e.to); return { l: a ? e.to : e.from, r: a ? e.from : e.to, same: a === b, v: 1 + Math.log2(1 + e.count) / 4 } })
  const price = () => {
    put(); let s = 0
    lines.forEach((e, i) => {
      const l = place.get(e.l)!, r = place.get(e.r)!; if (e.same) { s += Math.abs(l - r); return }
      s += .12 * e.v * Math.abs(Math.min(1, l / cols[0].length) - Math.min(1, r / cols[1].length))
      for (let j = 0; j < i; j++) { const f = lines[j]; if (!f.same && (l - place.get(f.l)!) * (r - place.get(f.r)!) < 0) s += 1 }
    })
    return s
  }
  let cost = price(); for (let go = true, k = 0; go && k < 12; k++) { go = false; for (const c of cols) for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) { [c[i], c[j]] = [c[j], c[i]]; const p = price(); if (p < cost - .02) { cost = p; go = true } else [c[i], c[j]] = [c[j], c[i]] } }

  if (senders.length) cols[0].push(LEFT); if (getters.length) cols[1].push(RIGHT); put()

  // sockets: one under another on the inner side of the loop, a free one beside them
  const small = phone ? .72 : 1, HH = phone ? 17 : 22, pitch = phone ? 21 : 27, gap = phone ? 72 : 24
  const room = new Map<string, Edge[]>(); for (const e of [...edges, ...loose.values()]) for (const id of e.from === e.to ? [e.from] : [e.from, e.to]) if (id) room.set(id, [...(room.get(id) ?? []), e])
  const other = (e: Edge, id: string) => (!e.to ? 99 : place.get(e.from === id ? e.to : e.from)!), size = new Map<string, { hw: number; hh: number; at: number[] }>()
  for (const id of [...cols[0], ...cols[1]]) {
    const l = room.get(id) ?? []; l.sort((a, b) => other(a, id) - other(b, id) || +(a.from > b.from) - +(a.from < b.from))
    const at: number[] = []; let y = 0; l.forEach((e, i) => { const r = capOf(ringOf(e.count) * small)[0]; if (i) y += Math.max(pitch, r + capOf(ringOf(l[i - 1].count) * small)[0] + 2); at.push(y) })
    size.set(id, { hw: HH + pitch / 2, hh: HH + y / 2, at: at.map((v) => v - y / 2) })
  }
  const tall = (c: string[]) => c.reduce((a, id) => a + size.get(id)!.hh * 2, 0), top = phone ? 48 : 26, foot = o.bare ? 40 : phone ? 130 : 186
  const H = Math.max(...cols.map((c) => tall(c) + Math.max(0, c.length - 1) * gap), phone ? 150 : 170), named = phone ? 0 : Math.min(196, o.w * .19), edge = named ? named + 16 : 6
  const sockets: Socket[] = [], jack = new Map<string, { x: number; y: number }>()
  cols.forEach((c, s) => { const free = c.length > 1 ? Math.min(phone ? 90 : 78, (H - tall(c)) / (c.length - 1)) : 0; let y = top + Math.max(0, H - tall(c) - free * (c.length - 1)) * (c.length > 1 ? .3 : .5)
    for (const id of c) {
      const z = size.get(id)!, x = s ? o.w - edge - z.hw : edge + z.hw, cy = -(y + z.hh), inner = x + (s ? -1 : 1) * pitch / 2, l = room.get(id) ?? [], more = id === LEFT ? senders : id === RIGHT ? getters : null, kind = more ? "wallet" : o.kind(id), lp = loop(x, cy, z.hw, z.hh, kind)
      const jacks = l.length ? l.map((e, i) => { const j = { x: inner, y: cy - z.at[i] }; jack.set(e.key + (e.from === id ? ":from" : ":to"), j); return j }) : [{ x: inner, y: cy }], spare = { x: x + (s ? 1 : -1) * pitch / 2, y: cy }
      if (l.some((e) => e.from === id && e.to === id)) for (const e of l) if (e.to === id) jack.set(e.key + ":to", spare)
      const got = more ? more.reduce((a, [, v]) => ({ sent: a.sent + v.sent, got: a.got + v.got }), { sent: 0, got: 0 }) : of(id)
      sockets.push({ key: id, id, kind, name: more ? plural(more.length, s ? "more recipient" : "more sender") : o.name(id), sent: more && s ? 0 : got.sent, got: more && !s ? 0 : got.got, more: more?.length, x, y: cy, hw: z.hw, hh: z.hh, side: s ? "right" : "left", jacks: [...jacks, spare], spare, loop: lp.p, loopLen: lp.len })
      y += z.hh * 2 + free
    } })
  const h = Math.round(top + H + foot), bumps: Bump[] = [], sideOf = new Map(sockets.map((s) => [s.id, s.side]))
  const cords = [...edges, ...loose.values()].map((e): Cord => {
    const r = ringOf(e.count) * small, A = jack.get(e.key + ":from")!, B = jack.get(e.key + ":to"), cap = capOf(r), z = cap[1] * .5, in1 = sideOf.get(e.from) === "right" ? -1 : 1, in2 = sideOf.get(e.to) === "right" ? -1 : 1
    const lies = e.end === "sent" || e.end === "waiting", a: End = { ...A, z }, b: End = !B ? { x: A.x + in1 * (phone ? 52 : 82), y: A.y + (phone ? 12 : 16), z: 24, air: in1 } : lies ? { x: B.x + in2 * (HH + cap[0] + (phone ? 15 : 22)), y: B.y, z: cap[0] * .8, lay: true, air: -in2 } : { ...B, z }
    bumps.push({ x: A.x, y: A.y, r: cap[0], h: cap[1] * .8 }); if (B && !lies) bumps.push({ x: B.x, y: B.y, r: cap[0], h: cap[1] * .8 })
    return cordOf(e, a, b, r, hung(a, b, B ? (phone ? 15 : 24) + .055 * Math.hypot(a.x - b.x, a.y - b.y) : 14), o)
  })
  const c = (id: string) => cords.find((x) => x.key === id)!, tied = [run.filter((e) => e.from === LEFT), run.filter((e) => e.from !== LEFT && e.to === RIGHT)].map((l) => l.map((e) => c(e.key)).filter(Boolean)), ties: Tie[] = tied.flatMap((l, i) => l.length > 1 ? [{ ropes: l.map((x) => x.rope), i: i ? N - 5 : 4, r: Math.max(...l.map((x) => x.r)) }] : [])
  const px = phone ? 56 : 84, py = -(h - foot + (phone ? 40 : 80))
  return { w: o.w, h, t0: o.from, t1: o.to, sockets, cords, bumps, seams: [], rest: o.bare ? AWAY : [{ x: o.w / 2 - px, y: py, z: 10 }, { x: o.w / 2 + px, y: py, z: 10 }], ties, form: "cross", left: rest }
}
export const AWAY: [End, End] = [{ x: -900, y: 900, z: 10 }, { x: -800, y: 900, z: 10 }]
/** The length of a cord that hangs `sag` below the straight line between its ends. */
const hung = (a: End, b: End, sag: number) => { const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); return Math.max(d * (1 + 8 / 3 * (sag / Math.max(d, 1)) ** 2), 20) }
function cordOf(e: Edge, a: End, b: End, r: number, len: number, o: Lay): Cord {
  const T = o.to - o.from || 1, top = Math.max(...e.stops.map((s) => s.count), 1)
  return { key: e.key, from: e.from, to: e.to || null, rope: rope({ ...a }, { ...b }, r, len, len * .1), look: lookOf(e.from, o.theme), messages: e.stops.flatMap((s) => (s.m ? [s.m] : [])), stops: e.stops, beads: e.stops.map((s) => Math.max(0, Math.min(1, ((s.te ? (s.ts + s.te) / 2 : s.ts) - o.from) / T))), big: top > 1 ? e.stops.map((s) => .55 + .75 * Math.sqrt(s.count / top)) : undefined, end: e.end, home: [a, b], r, len, dim: 0, tied: e.tied }
}

/** A phone's panel: one stream a row, its sender on the left and its recipient on the right, and nothing crosses. */
function rows(flows: Flow[], o: Lay): Panel {
  const keep = new Set(o.keep?.filter((x): x is string => !!x)), k = o.turn ?? 0, all = rank(flows, keep), some = all.slice(k * 8, k * 8 + 8), HH = 18, step = 124, sockets: Socket[] = [], cords: Cord[] = []
  some.forEach((f, i) => {
    const y = -(i * step + 64), xs = [HH + 22, o.w - HH - 22]
    ;[f.from, f.to].forEach((id, s) => { const kind = o.kind(id), l = loop(xs[s], y, HH, HH, kind), j = { x: xs[s], y }; sockets.push({ key: `${i}${s}${id}`, id, kind, name: o.name(id), sent: s ? 0 : f.count, got: s ? f.count : 0, x: xs[s], y, hw: HH, hh: HH, side: s ? "right" : "left", jacks: [j], spare: j, loop: l.p, loopLen: l.len, note: s ? "" : (f.failed ? `${n(f.count)}, ${f.failed === f.count ? "all" : n(f.failed)} failed` : plural(f.count, "message")) }) })
    const one = (n: number, end: Outcome, stops: Stop[]) => {
      const bad = end === "failed", up = bad && f.failed < f.count, r = Math.min(ringOf(n) * .74, up ? 4 : 99), cap = capOf(r), z = cap[1] * .5, lies = end === "sent" || end === "waiting"
      const a: End = { x: xs[0], y, z: up ? z + 9 : z }, b: End = bad ? { x: up ? xs[0] + 112 : xs[1] - 62, y: y - (up ? 42 : 6), z: 26, air: 1 } : lies ? { x: xs[1] - HH - cap[0] - 13, y, z: cap[0] * .8, lay: true, air: 1 } : { x: xs[1], y, z }
      cords.push(cordOf({ key: f.from + ">" + f.to + (bad ? "!" : ""), from: f.from, to: f.to, count: n, end, stops }, a, b, r, hung(a, b, up ? 2 : 12), o))
    }
    if (f.count > f.failed) one(f.count - f.failed, endOf(f, o), f.stops.filter((s) => s.count > s.failed).map((s) => ({ ...s, count: s.count - s.failed, failed: 0 })))
    if (f.failed) one(f.failed, "failed", f.stops.filter((s) => s.failed).map((s) => ({ ...s, count: s.failed })))
  })
  return { w: o.w, h: Math.max(some.length * step + 6, 60), t0: o.from, t1: o.to, sockets, cords, bumps: [], seams: [], rest: AWAY, ties: [], form: "rows", left: Math.max(0, all.length - k * 8 - some.length) }
}

/** The reader's own cord. */
export function leadCord(p: Panel, t: Theme): Cord {
  const [a, b] = p.rest.map((e) => ({ ...e })), r = p.w < 700 ? 5 : 6.4
  return { key: "lead", from: null, to: null, rope: rope(a, b, r, (b.x - a.x) * 1.18, 20), look: { a: hex(PAINT[t].lead), b: hex(PAINT[t].tracer), weave: 7, css: [PAINT[t].lead, PAINT[t].tracer] }, messages: [], stops: [], beads: [], end: "answered", home: [a, b], r, len: (b.x - a.x) * 1.18, lead: true, dim: 0 }
}

const BOOT = (r: number) => 13 + r * 2.1
/** Where along the cord a moment sits: clear of the two plugs. */
export const spot = (c: { rope: Rope }, u: number) => { const e = Math.min(.3, (BOOT(c.rope.r) + 6) / c.rope.len); return e + u * (1 - 2 * e) }

/** Plug at one end of a cord. In its socket it stands on the panel; out of it, the pin shows. */
export function plug(c: Rope, end: 0 | 1, col: V3, metal: V3, seated: number, dim = 0): Part[] {
  const i = end ? N - 1 : 0, j = end ? N - 3 : 2, e: V3 = [c.p[i * 3], c.p[i * 3 + 1], c.p[i * 3 + 2]], T = unit([e[0] - c.p[j * 3], e[1] - c.p[j * 3 + 1], e[2] - c.p[j * 3 + 2]]), [R, H] = capOf(c.r)
  let ax: V3 = [0, 0, 1]
  if (seated < 1) { const E = end ? c.b : c.a, out: V3 = E.lay ? [E.air ?? .12, E.air ? 0 : -1, .1] : [E.air ?? (end ? -.94 : .94), E.air ? .3 : .1, .34], d = out[0] * T[0] + out[1] * T[1] + out[2] * T[2], f = unit([out[0] - T[0] * d, out[1] - T[1] * d, out[2] - T[2] * d]); ax = unit([f[0] * (1 - seated), f[1] * (1 - seated), f[2] * (1 - seated) + seated]) }
  const base: V3 = [e[0] - ax[0] * H * .5, e[1] - ax[1] * H * .5, e[2] - ax[2] * H * .5]
  const dark = col.map((v) => v * .92) as V3, out: Part[] = [{ kind: "cap", p: base, axis: ax, s: [R, H], c: dark, dim }]
  if (seated < 1) out.push({ kind: "pin", p: base, axis: ax, s: [3 + c.r * .22, 17 + c.r * .8], c: metal, metal: .7, dim })
  return out
}
export function beads(c: { rope: Rope; beads: number[]; big?: number[]; dim: number }, t: Theme, pick = -1, size = 1): Part[] {
  const P = PAINT[t], room = c.rope.len / Math.max(1, c.beads.length), wide = Math.max(1.05, Math.min(Math.max(5.5, c.rope.r * .6), room * .32)) * size, out = Math.min(Math.max(1.5, c.rope.r * .2), .1 + room * .12), col = hex(P.bead), hot = hex(P.lead)
  return c.beads.map((u, i): Part => { const q = at(c.rope.p, spot(c, u)), on = i === pick; return { kind: "bead", p: [q[0], q[1], q[2]], axis: [q[3], q[4], q[5]], s: [c.rope.r + (on ? 4.2 : out), on ? Math.max(9, wide * 2) : wide * (c.big?.[i] ?? 1)], c: on ? hot : col, dim: c.dim } })
}
/** An answer: a collar in the recipient's own colour where the cord meets its plug. */
export function collar(r: Rope, to: string, t: Theme, dim = 0): Part { const q = at(r.p, 1 - (BOOT(r.r) + 1.5) / r.len); return { kind: "bead", p: [q[0], q[1], q[2]], axis: [q[3], q[4], q[5]], s: [r.r * 1.16 + 2.6, 5 + r.r * .3], c: braid(to, t).b, dim } }
export const metalOf = (t: Theme) => hex(PAINT[t].metal)
export const colour = hex
