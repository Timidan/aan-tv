// The landing's one move: the whole day lying back, down to its busiest sender, along that cord, to where it ends, and up until the panel lies flat.
import { at, flat, spot, unit, type Cam, type Cord, type Fly, type Panel, type Stage, type Stop, type V3 } from "@/cord"
import { project, toScreen } from "@/cord/stage"

/** A view: `mag` is how large a pixel of the panel is where it looks, `off` where on the screen that place is, from the middle. */
interface View { at: V3; dir: V3; mag: number; f: number; off: [number, number] }
const clamp = (x: number) => Math.max(0, Math.min(1, x)), ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t) }
const mix = (a: V3, b: V3, t: number) => a.map((v, i) => v + (b[i] - v) * t) as V3
/** Between two views: the size changes by equal steps to the eye, and the place moves as far as it seems from there. */
export function between(a: View, b: View, t: number): View {
  if (t <= 0) return a; if (t >= 1) return b
  const mag = a.mag ** (1 - t) * b.mag ** t, k = Math.abs(a.mag - b.mag) < .01 * a.mag ? t : (1 / mag - 1 / a.mag) / (1 / b.mag - 1 / a.mag)
  return { at: mix(a.at, b.at, k), dir: unit(mix(a.dir, b.dir, t)), mag, f: a.f ** (1 - t) * b.f ** t, off: [a.off[0] + (b.off[0] - a.off[0]) * t, a.off[1] + (b.off[1] - a.off[1]) * t] }
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export function camOf(v: View): Cam {
  const right = unit(cross([0, 1, 0], v.dir)), up = cross(v.dir, right), d = v.f / v.mag, s = v.at.map((x, i) => x - right[i] * v.off[0] / v.mag + up[i] * v.off[1] / v.mag) as V3
  return { eye: s.map((x, i) => x + v.dir[i] * d) as V3, look: s, f: v.f, up: [0, 1, 0] }
}
/** The view from `dir` that shows every loop and its name inside a box of the screen, as large as they fit, from the top. */
function whole(p: Panel, dir: V3, f: number, w: number, h: number, box: [number, number, number, number]): View {
  const v: View = { at: [p.w / 2, -p.h / 2, 0], dir, mag: .5, f, off: [0, 0] }, W = box[2] - box[0], H = box[3] - box[1], rows = p.form === "rows"
  const ends = p.sockets.flatMap((s) => { const left = s.side !== "right", x = rows ? (left ? 0 : p.w) : left ? s.x - s.hw - 136 : s.x + s.hw + 16 + Math.min(150, 9 * (s.name?.length ?? 10)), up = s.y + s.hh + (rows ? 44 : 0); return [[x, up], [x, s.y - s.hh]] as const })
  for (let i = 0; i < 24; i++) {
    const m = project(camOf(v), w, h), q = ends.map(([x, y]) => toScreen(m, [x, y, 0], w, h)), xs = q.map((c) => c[0]), ys = q.map((c) => c[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    v.off[0] += (box[0] + box[2] - x0 - x1) / 2; v.off[1] += box[1] - y0; v.mag *= Math.min(W / (x1 - x0), H / (y1 - y0)) ** .7
  }
  return v
}

let kept: { key: string; p: Panel; v: View } | null = null
/** What the reader is told, in order. `loose` only when the day has a loose end to show. */
export type Told = "wallet" | "band" | "program" | "loose"
export interface Ride { panel: Panel; w: number; vh: number; h: number; /** Where the first view begins, under the heading. */ top: number; stops: Told[] }
export const busiest = (p: Panel) => p.cords.filter((c) => c.from?.startsWith("0x") && c.to?.startsWith("0x") && c.end !== "failed").sort((a, b) => sum(b) - sum(a))[0] as Cord | undefined
const sum = (c: Cord) => c.stops.reduce((a, s) => a + s.count, 0)
/** The end that lies loose: a message that failed, else one a program left with a wallet. */
export const looseOf = (p: Panel) => p.cords.find((c) => c.end === "failed" && c.from?.startsWith("0x")) ?? p.cords.find((c) => c.end === "sent" && c.from?.startsWith("0x") && c.to?.startsWith("0x"))
/** How many screens of scrolling the ride takes. */
export const LONG = (stops: Told[]) => 1.1 + stops.length * .85

/** Where each stop begins and ends, as parts of the ride. The way along the cord is the longest. */
export function plan(stops: Told[]) {
  const size = stops.map((s) => (s === "band" ? 2.2 : 1)), lead = .8, land = 1.1, all = lead + size.reduce((a, b) => a + b, 0) + land
  let x = lead / all; return stops.map((key, i) => { const from = x; x += size[i] / all; return { key, from, to: x } })
}

export interface Where { p: number; told: Told | null; stop: Stop | null }
export function fly(s: Stage, r: Ride, scrolled: number): { fly: Fly | null; where: Where } {
  const p = clamp(scrolled / (r.vh * LONG(r.stops))), { panel: P, w, vh, h } = r, c = busiest(P)
  if (p >= 1 || !c) { if (s.picked) s.pick(null, -1); return { fly: null, where: { p: 1, told: null, stop: null } } }
  if (s.view.w !== w || s.view.h !== h) s.view = { ...s.view, w, h }
  const phone = w < 700, up = (y: number) => y - h / 2, F = Math.max(900, vh * 1.25)
  const parts = plan(r.stops), run = parts.find((x) => x.key === "band")!
  const key = [w, h, vh, r.top].join(); if (kept?.key !== key || kept.p !== P) kept = { key, p: P, v: whole(P, unit(phone ? [0, -.62, .8] : [-.14, -.78, .8]), F * 1.7, w, h, [phone ? 8 : w * .035, r.top, w - (phone ? 8 : w * .035), vh * (phone ? 1.4 : 1.22)]) }
  const open = kept.v
  const big = phone ? 2.6 : 4.2, off: [number, number] = phone ? [0, up(vh * .36)] : [w * .1, up(vh * .46)]
  const loop = P.sockets.find((x) => x.id === c.from)!, end = P.sockets.find((x) => x.id === c.to)!
  // a stop is never still: the view goes on turning and closing in while its words are read
  const seen = (x: number, y: number, dx: number, q: number): View => ({ at: [x, y, 0], dir: unit([dx + q * .5, -.8, .8]), mag: big * (.72 + .2 * q), f: F, off })
  const along = (u: number): View => { const q = at(c.rope.p, spot(c, u)), T = unit([q[3], q[4], 0]); return { at: [q[0], q[1], q[2]], dir: unit([-T[0] * .8, -T[1] * .8 - .42, .72]), mag: big * 1.25, f: F, off } }
  const loose = looseOf(P)?.rope.b, level: View = { at: [w / 2, -h / 2, 0], dir: [0, 0, 1], mag: 1, f: flat({ w }, 0, h).f, off: [0, 0] }
  let v = open, told: Told | null = null, stop: Stop | null = null, pick = -1
  const one = Math.min(...c.beads), two = Math.max(...c.beads), u = one + (two - one) * clamp((p - run.from - (run.to - run.from) * .12) / ((run.to - run.from) * .8))
  parts.forEach((x, i) => {
    const wide = x.to - x.from, a = i ? x.from - wide * .15 : 0, z = x.from + wide * .3, q = clamp((p - a) / (x.to - a))
    v = between(v, x.key === "band" ? along(u) : x.key === "wallet" ? seen(loop.x, loop.y, -.7, q) : x.key === "program" ? seen(end.x, end.y, -.8, q) : seen(loose?.x ?? 0, loose?.y ?? 0, -.5, q), ease((p - a) / (z - a)))
    if (p >= x.from + wide * .1) told = x.key
  })
  const gone = parts.at(-1)!.to, land = clamp((p - gone) / (1 - gone)); v = between(v, level, ease(land))
  if (land > .05) told = null
  if (told === "band") { let d = 9; c.beads.forEach((b, j) => { const e = Math.abs(b - u); if (e < d) { d = e; pick = j } }); stop = c.stops[pick] ?? null }
  if (pick !== (s.picked?.i ?? -1)) s.pick(pick < 0 ? null : c, pick)
  const near = clamp(p / parts[0].from) * (1 - land)
  return { fly: { cam: camOf(v), focus: [v.at[0], v.at[1], 0], reach: Math.max(w, h) * .62 * (1 - near) + 520 * near, fall: .5 * (1 - land), h }, where: { p, told, stop } }
}
