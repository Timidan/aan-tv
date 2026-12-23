// The panel in use: holds the ropes, answers the hand, draws only while something moves.
import { createGl, project, toScreen, unit, type Cam, type Painter, type Part, type Tube, type V3 } from "./gl"
import { N, apart, at, step, type End } from "./rope"
import { PAINT, beads, capOf, collar, colour, leadCord, look, lookOf, loop, loopTube, metalOf, plug, spot, type Cord, type Panel, type Socket, type Theme } from "./scene"
import type { Stop } from "./scene"
import { still } from "./still"

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches
let shared: Painter | undefined
export const painter = () => (shared ??= createGl(2048) ?? still())
const DIST = 2200
export const flat = (p: { w: number }, top: number, h: number): Cam => ({ eye: [p.w / 2, -top - h / 2, DIST], look: [p.w / 2, -top - h / 2, 0], f: DIST })

/** The same panel seen from the foot of it, its near edge as wide as the page. `a` is how far it lies back, in radians. */
export const leant = (p: { w: number; h: number }, a: number): Cam => { const s = Math.sin(a), c = Math.cos(a), look: V3 = [p.w / 2, -p.h / 2, 0]; return { eye: [look[0], look[1] - DIST * s, DIST * c], look, f: DIST - p.h / 2 * s } }
/** Where on the panel a point of the leaning picture is. */
export const under = (cam: Cam, w: number, h: number, x: number, y: number): [number, number] => {
  const D = DIST, s = (cam.look[1] - cam.eye[1]) / D, c = cam.eye[2] / D, X = x - w / 2, Y = h / 2 - y, dy = s * cam.f + c * Y, dz = -c * cam.f + s * Y, k = (12 - cam.eye[2]) / dz
  return [cam.eye[0] + X * k, cam.eye[1] + dy * k]
}

export interface Ask { from: string | null; to: string | null }
export interface Hooks { ask(a: Ask, c?: Cord): void; pick(s: Stop | null, c: Cord | null): void; settle?(s: Stop, c: Cord): void; more?(side: "left" | "right"): void }
type Grab = { cord: Cord; end: 0 | 1; other: string | null; moved: number } | { cord: Cord; t: number; line: Float32Array; moved: number; far: number }

export class Stage {
  lead: Cord; gone: { c: Cord; age: number }[] = []; running = false; still = 0; grab: Grab | null = null; over: Socket | null = null; picked: { c: Cord; i: number } | null = null; asked: Ask = { from: null, to: null }
  cam: Cam | null = null; view = { w: 0, h: 0 }; focus: V3 = [0, 0, 0]; reach = 900; fall = 0; dead = false; seen = false; left: number; age = 0; last = 0; slow = 0; asking = false; pixels = 3.2e6; crisp = 0; turn = 0
  canvas: HTMLCanvasElement; panel: Panel; theme: Theme; hooks: Hooks
  constructor(canvas: HTMLCanvasElement, panel: Panel, theme: Theme, hooks: Hooks, settle = 420) {
    this.canvas = canvas; this.panel = panel; this.theme = theme; this.hooks = hooks
    this.lead = leadCord(panel, theme); for (const k of panel.sockets) k.now = { ...box(k), grow: 1 }
    this.left = settle
  }
  ropes() { return [...this.panel.cords.map((c) => c.rope), ...this.gone.map((g) => g.c.rope), this.lead.rope] }
  paint(t: Theme) { this.theme = t; this.lead.look = leadCord(this.panel, t).look; for (const c of this.panel.cords) c.look = lookOf(c.from!, t); this.wake() }
  /** Another stretch, or other addresses: what is on both stays in the hand and changes its shape, the rest comes and goes. */
  change(next: Panel) {
    const old = new Map(this.panel.cords.map((c) => [c.key, c])), had = new Map(this.panel.sockets.map((k) => [k.key, k])), quick = calm()
    for (const c of next.cords) {
      const o = old.get(c.key); old.delete(c.key); c.look = lookOf(c.from!, this.theme)
      if (o && !quick) { const { p, q, r, len, a, b } = o.rope; Object.assign(c.rope, { p, q, r, len }); for (const [e, w] of [[c.rope.a, a], [c.rope.b, b]]) Object.assign(e, { x: w.x, y: w.y, z: w.z }); c.dim = o.dim }
      else if (!quick) c.rope.r = .6
    }
    if (!quick) for (const c of old.values()) { c.rope.a.free = c.rope.b.free = true; c.rope.hold = null; this.gone.push({ c, age: 0 }) }
    for (const k of next.sockets) { const o = had.get(k.key); k.now = o?.now && !quick ? o.now : { ...box(k), grow: quick ? 1 : .2 } }
    if (this.grab && !(this.grab.cord.lead)) this.grab = null
    this.over = null; this.picked = null; const moved = next.rest[0].y !== this.panel.rest[0].y || next.w !== this.panel.w; this.panel = next
    if (moved || !this.asked.from || !this.asked.to) this.set(this.asked); this.wake()
  }
  wake() { this.still = this.age = 0; if (!this.running && this.seen && !this.dead) { this.running = true; this.last = 0; requestAnimationFrame(this.tick) } }
  stop() { this.dead = true; clearTimeout(this.crisp) }
  /** On the screen or not: what nobody sees is not drawn, and does not move. */
  show(on: boolean) { this.seen = on; if (on) this.wake() }
  tick = (now: number) => {
    if (this.dead || !this.seen) { this.running = false; return }
    if (now - this.last < 12) { requestAnimationFrame(this.tick); return } // the same speed on a faster screen
    const ropes = this.ropes(), quick = calm(), P = this.panel; let most = 0, easing = false
    if (this.left > 0) { // the cords fall into place before they are first shown, a little in each frame, so that the page never waits for them
      const end = performance.now() + 9; while (this.left > 0 && performance.now() < end) this.left = step(ropes, P.bumps, true, P.ties) < .02 ? 0 : this.left - 1
      if (this.left > 0) { requestAnimationFrame(this.tick); return }
      for (const r of ropes) r.q.set(r.p)
    }
    if (!painter().ready()) { requestAnimationFrame(this.tick); return }
    this.watch(now - this.last); this.last = now
    const ease = (o: object, k: string, to: number, by: number, near = .05) => { const v = o as Record<string, number>, d = to - v[k]; if (Math.abs(d) < near || quick) v[k] = to; else { v[k] += d * by; easing = true } }
    for (const c of P.cords) {
      ease(c.rope, "r", c.r, .14); ease(c.rope, "len", c.len, .2, .5)
      ;[c.rope.a, c.rope.b].forEach((e, i) => { if (this.grab && "end" in this.grab && this.grab.cord === c && this.grab.end === i) return; const h = c.home[i]; e.free = h.free; e.lay = h.lay; e.air = h.air; ease(e, "x", h.x, .22); ease(e, "y", h.y, .22); ease(e, "z", h.z, .22) })
    }
    for (const g of this.gone) { g.age++; g.c.rope.r *= .9; g.c.dim += (1 - g.c.dim) * .12 } if (this.gone.length) { this.gone = this.gone.filter((g) => g.c.rope.r > .5); easing = true }
    for (const k of P.sockets) { const n = k.now!, was = n.x + n.y * 3 + n.hw * 7 + n.hh * 11 + n.grow; for (const f of ["x", "y", "hw", "hh"] as const) ease(n, f, k[f], .22); ease(n, "grow", 1, .2, .01); if (n.x + n.y * 3 + n.hw * 7 + n.hh * 11 + n.grow !== was) { const l = loop(n.x, n.y, n.hw * n.grow, n.hh * n.grow, k.kind); k.loop = l.p; k.loopLen = l.len } }
    if (quick) { if (!this.grab) for (let i = 0; i < 260 && step(ropes, P.bumps, true, P.ties) > .02; i++); else step(ropes, P.bumps, true, P.ties) }
    else for (let i = 0; i < 2; i++) most = step(ropes, P.bumps, !this.grab && this.age > 90, P.ties) // it comes to rest within a few seconds of the last touch
    const L = this.lead, want = L.home[0].free || L.home[1].free ? 190 : Math.hypot(L.rope.a.x - L.rope.b.x, L.rope.a.y - L.rope.b.y) * 1.08 + 44, need = this.grab && "end" in this.grab && this.grab.cord === L ? Math.max(190, want) : want
    ease(L.rope, "len", need, .16, .5)
    for (const c of P.cords) ease(c, "dim", this.matches(c) ? 0 : .8, .18, .01)
    this.still = most < .035 && !easing && !this.grab ? this.still + 1 : 0; this.age = this.grab || easing ? 0 : this.age + 1
    this.running = this.still <= 30 && this.age < 360 && !(quick && !this.grab && !easing)
    this.render(this.running); if (this.running) requestAnimationFrame(this.tick)
  }
  matches(c: Cord) { const a = this.asked; return (!a.from && !a.to) || c.stops.some((s) => (!a.from || s.from === a.from) && (!a.to || s.to === a.to)) || (!c.stops.length && !c.tied && (!a.from || c.from === a.from) && (!a.to || c.to === a.to)) }
  /** Told how long a picture took. After many slow ones: from then on fewer pixels while something moves. */
  watch(ms: number) { if (ms > 100) return; this.slow = ms > 24 ? this.slow + 1 : Math.max(0, this.slow - 2); if (this.slow > 20 && this.pixels > 6e5) { this.pixels *= .7; this.slow = 0 } }
  /** For a camera that moves with the page: drawn at once, and once more in full when it stands. */
  follow() {
    clearTimeout(this.crisp); if (!this.running) this.render(true)
    if (!this.asking) { this.asking = true; requestAnimationFrame((a) => requestAnimationFrame((b) => { this.asking = false; this.watch(b - a) })) }
    this.crisp = window.setTimeout(() => { if (!this.running) this.render(false) }, 140)
  }
  render(moving: boolean) {
    const g = painter(), { panel: P, theme: t } = this; if (!this.view.w || !this.seen || this.left > 0 || this.dead || !g.ready()) return
    const M = metalOf(t), tubes: Tube[] = [], parts: Part[] = []
    for (const s of P.sockets) {
      const n = s.now ?? { ...box(s), grow: 1 }, on = this.over === s || this.asked.from === s.id || this.asked.to === s.id, any = this.asked.from || this.asked.to, used = !any || on || P.cords.some((c) => this.matches(c) && (c.from === s.id || c.to === s.id)), dim = used || this.grab ? 0 : .55
      tubes.push(loopTube(s, lookOf(s.id, t), dim, on ? 6 : 4.6))
      for (const j of s.jacks) parts.push({ kind: s.kind === "program" ? "nut" : "jack", p: [j.x + n.x - s.x, j.y + n.y - s.y, 0], axis: [0, 0, 1], s: P.w < 700 ? [7.6, 4] : [9.6, 5], c: M, metal: .55, dim })
    }
    for (const e of P.rest) parts.push({ kind: "lid", p: [e.x, e.y, 0], axis: [0, 0, 1], s: [17, 4], c: colour(PAINT[t].sheet) })
    for (const g of this.gone) tubes.push({ p: g.c.rope.p, r: g.c.rope.r, len: g.c.rope.len, a: g.c.look.a, b: g.c.look.b, weave: g.c.look.weave, dim: g.c.dim })
    for (const c of [...P.cords, this.lead]) {
      const r = c.rope; tubes.push({ p: r.p, r: r.r, len: r.len, a: c.look.a, b: c.look.b, weave: c.look.weave, dim: c.dim, boot: 3 })
      const g2 = this.grab && "end" in this.grab && this.grab.cord === c ? this.grab : null, out = (e: End) => e.free || e.lay || e.air !== undefined
      parts.push(...plug(r, 0, c.look.a, M, out(r.a) || g2?.end === 0 ? 0 : 1, c.dim), ...(c.end === "waiting" && !c.lead && c.to === null ? [] : plug(r, 1, c.look.a, M, out(r.b) || g2?.end === 1 ? 0 : 1, c.dim)))
      if (c.end === "answered" && c.to && !c.lead && !c.tied) parts.push(collar(r, c.to, t, c.dim))
      if (c.beads.length) parts.push(...beads(c, t, this.picked?.c === c ? this.picked.i : -1))
    }
    for (const x of P.ties) { const q = x.ropes.map((r) => at(r.p, x.i / (N - 1))), m = [0, 1, 2, 3, 4, 5].map((d) => q.reduce((a, v) => a + v[d], 0) / q.length); parts.push({ kind: "bead", p: [m[0], m[1], m[2]], axis: unit([m[3], m[4], m[5]]), s: [apart(x) + x.r + 1, 16], c: colour(PAINT[t].bead) }) }
    const { w, h } = this.view, cam = this.cam ?? flat(P, 0, h), show = this.fall ? Math.min(h, innerHeight) : h, scale = Math.min(2.5, devicePixelRatio, Math.sqrt((moving ? this.pixels : 7e6) / w / show)), c = this.canvas
    g.draw({ w, h, show, scale, quick: moving ? (this.fall ? ++this.turn : 0) : undefined, cam, tubes, parts, look: look(t), focus: this.cam ? this.focus : [P.w / 2, -h / 2, 0], reach: this.cam ? this.reach : Math.max(w, h) * .56, fall: this.fall }, c)
    if (c.style.height !== show + "px") c.style.height = show + "px"
  }
  /** Put the reader's cord where the question is. */
  set(a: Ask) {
    this.asked = a; const L = this.lead, find = (id: string | null) => this.panel.sockets.find((s) => s.id === id), z = capOf(L.rope.r)[1] * .5 + 1
    const put = (e: End, id: string | null, i: 0 | 1, other: string | null) => { const s = find(id); if (s) Object.assign(e, { ...s.spare, z, free: false }); else if (other) e.free = true; else Object.assign(e, { ...this.panel.rest[i], free: false }) }
    put(L.rope.a, a.from, 0, a.to); put(L.rope.b, a.to, 1, a.from); if (a.from && a.from === a.to) L.rope.b.x -= 1
    L.home = [{ ...L.rope.a }, { ...L.rope.b }]; this.wake()
  }
  pick(c: Cord | null, i: number) { if (this.picked?.c === c && this.picked?.i === i) return; this.picked = c && i >= 0 ? { c, i } : null; this.hooks.pick(this.picked ? c!.stops[i] : null, c); this.wake() }

  // the hand
  hit(x: number, y: number): { cord: Cord; end?: 0 | 1; t?: number } | null {
    const grip = this.panel.w < 1000 ? 24 : 19; let best: { cord: Cord; end: 0 | 1 } | null = null, d0 = grip
    for (const c of [this.lead, ...this.panel.cords]) { if (c.dim > .5) continue; for (const end of [0, 1] as const) { const i = end ? N - 1 : 0, d = Math.hypot(c.rope.p[i * 3] - x, c.rope.p[i * 3 + 1] - y) - (c.lead ? 6 : 0); if (d < d0) { d0 = d; best = { cord: c, end } } } }
    if (best) return best
    let near: { cord: Cord; t: number } | null = null, s0 = 1e9
    for (const c of this.panel.cords) { if (c.dim > .5) continue; const [d, t, z] = closest(c.rope.p, x, y); if (d < c.rope.r + 9 && d - z * .2 < s0) { s0 = d - z * .2; near = { cord: c, t } } }
    return near
  }
  socketAt(x: number, y: number, room = 14) { let best: Socket | null = null, b = room; for (const s of this.panel.sockets) { const d = Math.max(Math.abs(x - s.x) - s.hw, Math.abs(y - s.y) - s.hh); if (d < b) { b = d; best = s } } return best }
  down(x: number, y: number) {
    const h = this.hit(x, y); if (!h) return false
    if (h.end !== undefined) { const c = h.cord; this.grab = { cord: c, end: h.end, other: c.lead ? (h.end ? this.asked.from : this.asked.to) : (h.end ? c.from : c.to), moved: 0 }; const e = h.end ? c.rope.b : c.rope.a; e.free = false; e.lay = false; e.air = undefined; e.z = 46 }
    else { this.grab = { cord: h.cord, t: h.t!, line: h.cord.rope.p.slice(), moved: 0, far: 0 }; this.slide(x, y) }
    this.move(x, y); this.wake(); return true
  }
  slide(x: number, y: number) {
    const g = this.grab; if (!g || "end" in g) return; const c = g.cord, [d, t] = closest(g.line, x, y), p = at(g.line, t), k = Math.min(1, 90 / Math.max(1, d)); g.t = t
    const i = Math.round(t * (N - 1)), wide = c.rope.r > 8 ? 6 : 2, dx = (x - p[0]) * k, dy = (y - p[1]) * k // the hand takes a length of it, longer the thicker it is
    c.rope.hold = { i: i - wide, at: Array.from({ length: wide * 2 + 1 }, (_, o) => { const j = Math.max(0, Math.min(N - 1, i - wide + o)) * 3, f = Math.exp(-(((o - wide) / wide) ** 2) * 1.6); return [g.line[j] + dx * f, g.line[j + 1] + dy * f, 20 + 16 * f, .45 * f] }) }
    this.pick(c, nearest(c, t))
  }
  move(x: number, y: number) {
    const g = this.grab
    if (!g) { const h = this.hit(x, y), c = h?.cord.lead ? null : h?.cord ?? null; if (h && h.t !== undefined && c) this.pick(c, nearest(c, h.t)); const s = h ? null : this.socketAt(x, y); if (s !== this.over) { this.over = s; this.wake() } return h ? (h.end !== undefined ? "grab" : "ew-resize") : s ? "pointer" : "" }
    g.moved++; if ("end" in g) { const e = g.end ? g.cord.rope.b : g.cord.rope.a, s = this.socketAt(x, y, 26); e.x = x; e.y = y; this.over = s; if (s) { e.x += (s.spare.x - x) * .5; e.y += (s.spare.y - y) * .5 } } else this.slide(x, y)
    this.wake(); return "grabbing"
  }
  up(x: number, y: number) {
    const g = this.grab; this.grab = null; const over = this.over; this.over = null
    if (!g) { const s = this.socketAt(x, y); if (s) this.touch(s); return }
    if ("end" in g) {
      const c = g.cord, to = g.moved < 4 && !c.lead ? (g.end ? c.to : c.from) : over && !over.more ? over.id : null
      if (g.moved < 4 && !c.lead) this.hooks.ask({ from: real(c.from), to: real(c.to) }, c); else this.hooks.ask(g.end ? { from: real(g.other), to } : { from: to, to: real(g.other) })
      if (c.lead) this.set(this.asked)
    } else {
      const c = g.cord; c.rope.hold = null; if (g.moved < 4) this.hooks.ask({ from: real(c.from), to: real(c.to) }, c); else if (this.picked) this.hooks.settle?.(c.stops[this.picked.i], c)
    }
    this.wake()
  }
  /** A press on a socket: plug my cord in there, or take it out. */
  touch(s: { id: string; got: number; sent: number; more?: number; side?: string }) {
    if (s.more) { this.hooks.more?.(s.side === "right" ? "right" : "left"); return }
    const a = this.asked
    if (a.from === s.id) this.hooks.ask({ ...a, from: null }); else if (a.to === s.id) this.hooks.ask({ ...a, to: null })
    else if (a.from && !a.to) this.hooks.ask({ from: a.from, to: s.id }); else if (a.to && !a.from) this.hooks.ask({ from: s.id, to: a.to })
    else this.hooks.ask(s.sent >= s.got ? { from: s.id, to: null } : { from: null, to: s.id })
  }
}
const box = (s: Socket) => ({ x: s.x, y: s.y, hw: s.hw, hh: s.hh }), real = (id: string | null) => (id?.startsWith("0x") ? id : null)
const nearest = (c: Cord, t: number) => { let b = -1, d = 1e9; c.beads.forEach((u, i) => { const e = Math.abs(spot(c, u) - t); if (e < d) { d = e; b = i } }); return b }
function closest(p: Float32Array, x: number, y: number): [number, number, number] {
  let d = 1e9, t = 0, z = 0
  for (let i = 0; i < N - 1; i++) { const k = i * 3, dx = p[k + 3] - p[k], dy = p[k + 4] - p[k + 1], u = Math.max(0, Math.min(1, ((x - p[k]) * dx + (y - p[k + 1]) * dy) / (dx * dx + dy * dy || 1))), e = Math.hypot(p[k] + dx * u - x, p[k + 1] + dy * u - y); if (e < d) { d = e; t = (i + u) / (N - 1); z = p[k + 2] } }
  return [d, t, z]
}
export { loop, project, toScreen }
