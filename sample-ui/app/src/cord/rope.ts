// A cord is a chain of points under gravity: Verlet steps, length and bend constraints, and a push apart where two cords touch.
// The panel stands upright, so gravity is -y; z points at the reader and the panel is z = 0.
export const N = 32
export interface End { x: number; y: number; z: number; free?: boolean; lay?: boolean; /** Out of any socket: which way its plug points, -1 left and 1 right. */ air?: number }
export interface Rope { p: Float32Array; q: Float32Array; r: number; len: number; a: End; b: End; hold?: { i: number; at: number[][] } | null; still?: boolean }
/** Cords bound together at one point of each. */
export interface Tie { ropes: Rope[]; i: number; /** the thickest of them */ r: number }
/** How far each lies from the middle of its tie. */
export const apart = (t: Tie) => t.r * 1.05 / Math.sin(Math.PI / t.ropes.length)
export interface Bump { x: number; y: number; r: number; h: number }

const smooth = (a: End, b: End, sag: number, p: Float32Array) => {
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), s = 4 * t * (1 - t)
    p[i * 3] = a.x + (b.x - a.x) * t; p[i * 3 + 1] = a.y + (b.y - a.y) * t - sag * s; p[i * 3 + 2] = a.z + (b.z - a.z) * t + 34 * s
  }
}
export function rope(a: End, b: End, r: number, len: number, sag = 30): Rope {
  const p = new Float32Array(N * 3); smooth(a, b, sag, p)
  return { p, q: p.slice(), r, len, a, b }
}

const cell = 30, SLOTS = 4096, first = new Int32Array(SLOTS); let after = new Int32Array(0)
const slot = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & (SLOTS - 1)
/** Brings every two points that are `gap` apart on a cord towards `L` from each other; with `only`, no nearer than that. */
function link(p: Float32Array, gap: number, L: number, k: number, only: boolean) {
  for (let a = 0, b = gap * 3; b < N * 3; a += 3, b += 3) {
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
    if (only && l > L) continue
    const f = (l - L) / l * k * .5; p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f
  }
}
const pin = (p: Float32Array, i: number, e: End) => { p[i * 3] = e.x; p[i * 3 + 1] = e.y; p[i * 3 + 2] = e.z }
/** One step of 1/120 s. Returns the fastest movement in it, so the caller knows when everything lies still. */
export function step(ropes: Rope[], bumps: Bump[], fast = false, ties: Tie[] = []): number {
  let most = 0; const damp = fast ? .955 : .984
  for (const { p, q, still } of ropes) if (!still) for (let k = 0; k < N * 3; k++) { const v = (p[k] - q[k]) * damp; q[k] = p[k]; p[k] += v - (k % 3 === 1 ? .17 : k % 3 === 2 ? .035 : 0) }
  // cords slide over each other: two that touch are pushed apart, mostly towards the reader
  if (ropes.length > 1) {
    if (after.length < ropes.length * N) after = new Int32Array(ropes.length * N)
    first.fill(-1); ropes.forEach(({ p }, ci) => { for (let i = 1; i < N - 1; i++) { const h = slot(Math.floor(p[i * 3] / cell), Math.floor(p[i * 3 + 1] / cell)), o = ci * N + i; after[o] = first[h]; first[h] = o } })
    ropes.forEach((c, ci) => {
      if (c.still) return
      const p = c.p
      for (let i = 1; i < N - 1; i++) {
        const k = i * 3, gx = Math.floor(p[k] / cell), gy = Math.floor(p[k + 1] / cell)
        for (let ox = -1; ox < 2; ox++) for (let oy = -1; oy < 2; oy++) for (let o = first[slot(gx + ox, gy + oy)]; o >= ci * N + N; o = after[o]) { // later cords come first in a slot
          const d = ropes[(o / N) | 0], q = d.p, j = (o % N) * 3, dx = p[k] - q[j], dy = p[k + 1] - q[j + 1], dz = p[k + 2] - q[j + 2], want = (c.r + d.r) * 1.04, L2 = dx * dx + dy * dy + dz * dz
          if (L2 >= want * want || L2 < 1e-4) continue
          const L = Math.sqrt(L2), push = (want - L) * .3 / L, lift = (want - L) * (dz >= 0 ? .22 : -.22)
          const wc = c.r / (c.r + d.r), wd = 1 - wc // the thick one hardly moves
          p[k] += dx * push * wd * .5; p[k + 1] += dy * push * wd * .5; p[k + 2] += dz * push * wd + lift * wd
          q[j] -= dx * push * wc * .5; q[j + 1] -= dy * push * wc * .5; q[j + 2] -= dz * push * wc + lift * wc
        }
      }
    })
  }
  for (const t of ties) { // they lie round the middle of the tie
    const k = t.i * 3, m = [0, 1, 2].map((d) => t.ropes.reduce((a, c) => a + c.p[k + d], 0) / t.ropes.length), R = apart(t)
    t.ropes.forEach((c, i) => { const a = Math.PI / 2 - i / t.ropes.length * Math.PI * 2, to = [m[0], m[1] + Math.sin(a) * R, Math.max(R + t.r, m[2]) + Math.cos(a) * R * .9]; for (let d = 0; d < 3; d++) c.p[k + d] += (to[d] - c.p[k + d]) * .4 })
  }
  for (const c of ropes) {
    if (c.still) continue
    const { p, q, r } = c, seg = c.len / (N - 1)
    for (let it = 0; it < 22; it++) {
      link(p, 1, seg, 1, false)
      if (it % 3 === 0) link(p, 2, seg * 1.93, .35, true)
      if (r > 8 && it % 3 === 1) link(p, 4, seg * 3.88, Math.min(.5, r * .035), true) // a thick cord bends wide
      if (!c.a.free) pin(p, 0, c.a); if (!c.b.free) pin(p, N - 1, c.b)
      if (c.hold) c.hold.at.forEach((g, o) => { const i = c.hold!.i + o; if (i > 0 && i < N - 1) for (let d = 0; d < 3; d++) p[i * 3 + d] += (g[d] - p[i * 3 + d]) * g[3] })
    }
    for (let i = 0; i < N; i++) {
      const k = i * 3, x = p[k], y = p[k + 1]; let floor = r + .5
      if (i > 1 && i < N - 2) for (const b of bumps) { const far = b.r + r * .5 + 6, dx = x - b.x, dy = y - b.y; if (dx > far || dx < -far || dy > far || dy < -far) continue; const d = Math.sqrt(dx * dx + dy * dy) - far; if (d < 0) floor = Math.max(floor, r + b.h * Math.min(1, -d / 6)) }
      if (p[k + 2] < floor) { p[k + 2] += (floor - p[k + 2]) * .5; q[k] += (x - q[k]) * .12; q[k + 1] += (y - q[k + 1]) * .12 } // the paint holds a cord a little
      if (i && i < N - 1) most = Math.max(most, Math.abs(x - q[k]) + Math.abs(y - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) * .3)
    }
  }
  return most
}

/** Where a cord is at `t` (0 to 1), and which way it runs there. */
export function at(p: Float32Array, t: number): [number, number, number, number, number, number] {
  const x = Math.max(0, Math.min(N - 1.001, t * (N - 1))), i = Math.floor(x), f = x - i, o: number[] = [], g: number[] = []
  for (let d = 0; d < 3; d++) {
    const v = (j: number) => p[Math.max(0, Math.min(N - 1, j)) * 3 + d], a = i ? v(i - 1) : 2 * v(0) - v(1), b = v(i), c = v(i + 1), e = i + 2 < N ? v(i + 2) : 2 * v(N - 1) - v(N - 2)
    o.push(.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - e) * f * f + (3 * b - a - 3 * c + e) * f * f * f))
    g.push(.5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - e) * f + 3 * (3 * b - a - 3 * c + e) * f * f))
  }
  const l = Math.hypot(g[0], g[1], g[2]) || 1
  return [o[0], o[1], o[2], g[0] / l, g[1] / l, g[2] / l]
}
