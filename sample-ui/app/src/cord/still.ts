// The same things drawn flat with canvas 2D, where there is no WebGL2: one still picture, the same colours, one shadow.
import { N } from "./rope"
import { project, toScreen, type Painter, type Shot, type V3 } from "./gl"

const css = (c: V3, ground: V3, dim = 0) => `rgb(${c.map((v, i) => Math.round((v + (ground[i] - v) * dim) * 255)).join(" ")})`
export function still(): Painter {
  return { canvas: null, ready: () => true, draw(s: Shot, on: HTMLCanvasElement) {
    const g = on.getContext("2d")!; on.width = Math.round(s.w * s.scale); on.height = Math.round(Math.min(s.h, s.show ?? s.h) * s.scale); g.scale(s.scale, s.scale); g.lineCap = "butt"; g.lineJoin = "round"
    const m = project(s.cam, s.w, s.h), G = s.look.ground, to = (p: V3) => toScreen(m, p, s.w, s.h), big = (p: V3) => s.cam.f / to(p)[2]
    const mid = (p: Float32Array) => p[(N >> 1) * 3 + 2]
    const part = (p: Shot["parts"][number]) => {
      const c = to(p.p), k = big(p.p), r = p.s[0] * k; g.fillStyle = css(p.c, G, p.dim)
      if (p.kind === "bead" || p.kind === "pin" || (p.kind === "lid" && Math.abs(p.axis[2]) < .5)) { const e = to([p.p[0] + p.axis[0] * p.s[1], p.p[1] + p.axis[1] * p.s[1], p.p[2] + p.axis[2] * p.s[1]]), back = p.kind === "pin", l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1, x = (e[0] - c[0]) / l, y = (e[1] - c[1]) / l, h = p.s[1] * k; g.lineWidth = r * 2; g.strokeStyle = g.fillStyle; g.beginPath(); g.moveTo(c[0] - x * (back ? h : h / 2), c[1] - y * (back ? h : h / 2)); g.lineTo(c[0] + (back ? 0 : x * h / 2), c[1] + (back ? 0 : y * h / 2)); g.stroke(); return }
      g.beginPath(); if (p.kind === "nut") for (let i = 0; i < 6; i++) g.lineTo(c[0] + Math.cos(i * Math.PI / 3) * r, c[1] + Math.sin(i * Math.PI / 3) * r); else g.arc(c[0], c[1], r, 0, 7); g.fill()
      if (p.kind === "jack" || p.kind === "nut") { g.fillStyle = "rgb(0 0 0 / .75)"; g.beginPath(); g.arc(c[0], c[1], r * .5, 0, 7); g.fill() }
    }
    for (const p of s.parts) if (p.back) part(p)
    for (const t of [...s.tubes].sort((a, b) => mid(a.p) - mid(b.p))) {
      const q = Array.from({ length: N }, (_, i) => to([t.p[i * 3], t.p[i * 3 + 1], t.p[i * 3 + 2]])), k = big([t.p[48], t.p[49], t.p[50]]), W = t.r * 2 * k
      const line = (dy = 0) => { g.beginPath(); g.moveTo(q[0][0], q[0][1] + dy); for (let i = 1; i < N - 1; i++) g.quadraticCurveTo(q[i][0], q[i][1] + dy, (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2 + dy); g.lineTo(q[N - 1][0], q[N - 1][1] + dy) }
      g.setLineDash([]); g.lineWidth = W; g.strokeStyle = "rgb(0 0 0 / .22)"; line(3 + W * .25); g.stroke()
      g.strokeStyle = css(t.a, G, t.dim); line(); g.stroke(); g.strokeStyle = css(t.b, G, t.dim); g.setLineDash([W * .5, W * (t.weave % 3 === 0 ? 1.1 : .6)]); g.lineWidth = W * .86; line(); g.stroke()
      g.setLineDash([]); g.lineWidth = W * .28; g.strokeStyle = `rgb(255 255 255 / ${t.dim ? .06 : .2})`; line(-W * .24); g.stroke()
    }
    for (const p of [...s.parts].sort((a, b) => a.p[2] - b.p[2])) if (!p.back) part(p)
  } }
}
