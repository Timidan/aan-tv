// The same cord at the size of a word: one row, one address, one stretch of days. Drawn once, kept, and copied from then on.
import { useEffect, useRef, type CSSProperties } from "react"
import type { Outcome } from "@/lib/live-types"
import { createGl, type Painter, type Part, type Tube } from "./gl"
import { N, rope, step, type End } from "./rope"
import { PAINT, braid, capOf, collar, colour, loop, loopTube, look, metalOf, plug, type Kind, type Theme } from "./scene"
import { flat } from "./stage"
import { still } from "./still"
import { useCordTheme } from "./theme"

interface Job { key: string; w: number; h: number; theme: Theme; make: () => { tubes: Tube[]; parts: Part[] }; done: Set<(c: HTMLCanvasElement) => void> }
const kept = new Map<string, HTMLCanvasElement>(), queue = new Map<string, Job>()
let small: Painter | undefined, busy = false
/** Draws what is asked for a few at a time, so that a table of a hundred rows never holds the page. */
function work() {
  if (!(small ??= createGl(512) ?? still()).ready()) { requestAnimationFrame(work); return }
  const g = small, end = performance.now() + 7
  for (const j of queue.values()) {
    queue.delete(j.key)
    const scale = Math.max(2, Math.min(3, devicePixelRatio)), c = document.createElement("canvas")
    g.draw({ w: j.w, h: j.h, scale, cam: flat({ w: j.w }, 0, j.h), ...j.make(), look: look(j.theme), focus: [j.w / 2, -j.h / 2, 0], reach: Math.max(j.w, j.h) * .62 }, c)
    if (kept.size > 1200) kept.delete(kept.keys().next().value!)
    kept.set(j.key, c); for (const f of j.done) f(c)
    if (performance.now() > end) break
  }
  busy = queue.size > 0; if (busy) requestAnimationFrame(work)
}
function ask(j: Omit<Job, "done">, f: (c: HTMLCanvasElement) => void) {
  const c = kept.get(j.key); if (c) { f(c); return () => {} }
  const q = queue.get(j.key) ?? { ...j, done: new Set() }; q.done.add(f); queue.set(j.key, q)
  if (!busy) { busy = true; requestAnimationFrame(work) }
  return () => { q.done.delete(f); if (!q.done.size) queue.delete(j.key) }
}

function Sprite({ w, h, label, make, id, className, style }: { w: number; h: number; label?: string; make: (t: Theme) => { tubes: Tube[]; parts: Part[] }; id: string; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null), theme = useCordTheme(), key = `${id}|${w}|${h}|${theme}`
  useEffect(() => {
    const c = ref.current!; let drop = () => {}
    const go = () => { drop = ask({ key, w, h, theme, make: () => make(theme) }, (from) => { c.width = from.width; c.height = from.height; c.getContext("2d")!.drawImage(from, 0, 0) }) }
    if (kept.has(key)) { go(); return }
    const see = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { see.disconnect(); go() } }, { rootMargin: "300px" }); see.observe(c)
    return () => { see.disconnect(); drop() }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className={className} style={{ display: "block", flex: "none", width: w, height: h, ...style }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}

/** An address, as its own loop of cord: round for a wallet, square for a program. */
export function AddressMark({ id, kind, size = 34, className }: { id: string; kind: Kind; size?: number; className?: string }) {
  const w = size + 14, m = w / 2 // room for its shadow
  return <Sprite id={`mark${id}${kind}`} w={w} h={w} className={className} style={{ margin: -7 }} make={(theme) => {
    const h = size * .36, l = loop(m, -m, h, h, kind)
    return { tubes: [loopTube({ loop: l.p, loopLen: l.len }, braid(id, theme), 0, size * .1)], parts: [{ kind: kind === "program" ? "nut" : "jack", p: [m, -m, 0], axis: [0, 0, 1], s: [size * .17, 4], c: metalOf(theme), metal: .55 }] }
  }} />
}

/** One message, or a pile of alike ones, between its two addresses: a row's own cord. */
export function Strand({ from, to, a = "wallet", b = "program", outcome, count = 1, w = 176, h = 54, className }: { from: string; to: string; a?: Kind; b?: Kind; outcome: Outcome; count?: number; w?: number; h?: number; className?: string }) {
  const thick = Math.round(Math.log2(count) * 2)
  return <Sprite id={`strand${from}${to}${a}${b}${outcome}${thick}`} w={w} h={h} className={className} make={(theme) => {
    const hh = 13, y = -19, x0 = 20, x1 = w - 20, r = Math.min(6.4, 2.7 + .31 * thick), z = capOf(r)[1] * .5, L = loop(x0, y, hh, hh, a), R = loop(x1, y, hh, hh, b), lb = braid(from, theme), rb = braid(to, theme), M = metalOf(theme)
    const bad = outcome === "failed", lay = outcome === "sent" || outcome === "queued" || outcome === "waiting", off = outcome === "not_run"
    const A: End = { x: x0, y, z }, B: End = bad ? { x: x1 - 46, y: -44, z: 9 } : lay || off ? { x: x1 - 27, y: y - 9, z: 7, lay: true } : { x: x1, y, z }
    const c = rope(A, B, r, Math.hypot(A.x - B.x, A.y - B.y) * (bad ? 1.02 : 1.05) + 3, 9); for (let i = 0; i < 90; i++) step([c], [], true)
    return { tubes: [loopTube({ loop: L.p, loopLen: L.len }, lb, 0, 3.1), loopTube({ loop: R.p, loopLen: R.len }, rb, 0, 3.1), { p: c.p, r, len: c.len, a: lb.a, b: lb.b, weave: lb.weave, boot: 3 }],
      parts: [{ kind: b === "program" ? "nut" : "jack", p: [x1, y, 0], axis: [0, 0, 1], s: [6.4, 4], c: M, metal: .55 }, ...(off ? [{ kind: "lid", p: [x1, y, 4], axis: [0, 0, 1], s: [9, 4], c: lb.a } as Part] : []), ...(outcome === "answered" ? [collar(c, to, theme)] : []), ...plug(c, 0, lb.a, M, 1), ...plug(c, 1, lb.a, M, bad || lay || off ? 0 : 1)] }
  }} />
}

/** Counts over time: beads on a straight cord, one place per stretch, as big as its count. An empty stretch is bare cord; null was not read, and has no cord. */
export interface Bin { ok: number; failed: number; open: number }
export function Beads({ id, bins, w, h = 74, from, label, className }: { id: string; bins: (Bin | null)[]; w: number; h?: number; from: string | null; label?: string; className?: string }) {
  const sums = bins.map((b) => (b ? b.ok + b.failed + b.open : null)), sum = sums.reduce<number>((a, b) => a + (b ?? 0), 0)
  return <Sprite id={`beads${id}${from}${sums.join()}`} w={w} h={h} className={className} label={label ?? `${sum} messages over ${bins.length} equal stretches`} make={(theme) => {
    const y = -h / 2, ink = colour(PAINT[theme].ink), b = from ? braid(from, theme) : { a: ink, b: ink, weave: 0 }, most = Math.max(1, ...sums.map((n) => n ?? 0)), wide = (w - 40) / bins.length, x = (i: number) => 20 + i * wide, parts: Part[] = [], tubes: Tube[] = []
    sums.forEach((n, i) => {
      if (n) parts.push({ kind: "bead", p: [x(i + .5), y, 8], axis: [1, 0, 0], s: [4.6 + (h * .4 - 4.6) * Math.sqrt(n / most), Math.max(2.5, wide * .72)], c: colour(PAINT[theme].bead) })
      if (n === null || (i && sums[i - 1] !== null)) return
      let j = i; while (j < sums.length && sums[j] !== null) j++
      const a = i ? x(i) : 8, z = j < sums.length ? x(j) : w - 8, p = new Float32Array(N * 3); for (let k = 0; k < N; k++) p.set([a + (z - a) * k / (N - 1), y, 8], k * 3)
      tubes.push({ p, r: 3.2, len: z - a, a: b.a, b: b.b, weave: b.weave })
    })
    return { tubes, parts }
  }} />
}
