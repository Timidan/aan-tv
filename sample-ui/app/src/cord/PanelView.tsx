// A panel in the page: a stage, a hand, the names beside it, and the same thing in words for keyboards and readers.
import { useEffect, useRef, useState } from "react"
import { OUTCOME, methodOf, nameOf } from "@/components/between/names"
import { fmtDay, fmtTime, n, plural } from "@/lib/data"
import { shortId } from "@/lib/live"
import type { LiveMessage } from "@/lib/live-types"
import type { Cam, V3 } from "./gl"
import type { Cord, Panel, Socket, Stop } from "./scene"
import { Stage, calm, leant, painter, project, toScreen, under, type Ask } from "./stage"
import { useCordTheme } from "./theme"
import "./cord.css"

export const NONE: Ask = { from: null, to: null }
/** The width of the page, a moment after it stops changing. */
export function useWidth() { const [w, set] = useState(() => document.documentElement.clientWidth); useEffect(() => { let t = 0; const f = () => { clearTimeout(t); t = window.setTimeout(() => set(document.documentElement.clientWidth), 120) }; addEventListener("resize", f); return () => { clearTimeout(t); removeEventListener("resize", f) } }, []); return w }

/** Where the reader stands. null is flat, straight on. */
export interface Fly { cam: Cam; focus: V3; reach: number; fall: number; h: number }
export interface PanelViewProps {
  /** From `build`, `lay`, `one` or `hanging`. A new one changes the panel in place: cords swell, thin, come and go. */
  panel: Panel
  ask?: Ask
  onAsk?: (a: Ask) => void
  /** Called on scroll: where to look from. While it answers, the panel cannot be touched. */
  fly?: (stage: Stage) => Fly | null
  /** Lay the panel back by this many radians. It still answers the hand. */
  tilt?: number
  /** The message picked elsewhere on the page: its bead lights up here. */
  now?: string | null
  /** The moment on a cord under the hand, and the one it was let go on. */
  onPick?: (s: Stop | null) => void
  onSettle?: (s: Stop) => void
  /** A gathered loop was pressed: show the next addresses. */
  onMore?: (side: "left" | "right") => void
  /** The message to show on the slip when a moment holds more than one. */
  detail?: LiveMessage | null
  height?: number
  label?: string
}
export function PanelView({ panel, ask = NONE, onAsk, fly, tilt = 0, now, onPick, onSettle, onMore, detail, height, label = "Addresses and the cords between them" }: PanelViewProps) {
  const { w } = panel, H = height ?? Math.round(panel.h * Math.cos(tilt)), theme = useCordTheme(), touch = w < 700
  const ref = useRef<HTMLCanvasElement>(null), st = useRef<Stage | null>(null), slip = useRef<HTMLDivElement>(null), [at, setAt] = useState<Stop | null>(null), [flown, setFlown] = useState(!!fly)
  const hooks = useRef({ onAsk, onPick, onSettle, onMore }); useEffect(() => { hooks.current = { onAsk, onPick, onSettle, onMore } })
  const cam = tilt ? leant(panel, tilt) : null, M = cam && project(cam, w, H), seenAt = (x: number, y: number): [number, number] => { if (!M) return [x, -y]; const q = toScreen(M, [x, y, 0], w, H); return [q[0], q[1]] }
  const place = (e: { clientX: number; clientY: number }): [number, number] => { const r = ref.current!.getBoundingClientRect(), x = (e.clientX - r.left) * w / r.width, y = e.clientY - r.top; return cam ? under(cam, w, H, x, y) : [x, -y] }
  const lean = (s: Stage) => { s.cam = cam; if (cam) { s.focus = [w / 2, -panel.h / 2, 0]; s.reach = Math.max(w, panel.h) * .6 } }
  useEffect(() => {
    const s = new Stage(ref.current!, panel, theme, { ask: (a) => hooks.current.onAsk?.(a), pick: (x) => { setAt(x); hooks.current.onPick?.(x) }, settle: (x) => hooks.current.onSettle?.(x), more: (x) => hooks.current.onMore?.(x) }, calm() ? 900 : 260)
    s.view = { w, h: H }; lean(s); st.current = s; s.set(ask)
    const look = new IntersectionObserver((e) => { s.show(e.at(-1)!.isIntersecting); f() }, { rootMargin: "80px" }); look.observe(ref.current!)
    function f() { if (!fly || !s.seen) return; const v = fly(s); setFlown(!!v); if (!v) { s.cam = null; s.fall = 0 } else { s.cam = v.cam; s.focus = v.focus; s.reach = v.reach; s.fall = v.fall; if (s.view.h !== v.h) s.view = { ...s.view, h: v.h } } s.follow() }
    if (fly) addEventListener("scroll", f, { passive: true })
    return () => { s.stop(); look.disconnect(); removeEventListener("scroll", f) }
  }, [!!fly]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const s = st.current; if (!s) return; if (!fly || !s.cam) s.view = { ...s.view, w, h: H }; if (!fly) lean(s); if (s.panel !== panel) s.change(panel); else s.wake() }, [panel, w, H]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { st.current?.paint(theme) }, [theme])
  useEffect(() => { st.current?.set(ask) }, [ask.from, ask.to]) // eslint-disable-line react-hooks/exhaustive-deps
  // touch: a plug belongs to the finger, everything else scrolls
  useEffect(() => { const c = ref.current; if (!c) return; const f = (e: TouchEvent) => { const [x, y] = place(e.touches[0]), h = st.current?.hit(x, y); if (h && h.end !== undefined && h.cord.lead) e.preventDefault() }; c.addEventListener("touchstart", f, { passive: false }); return () => c.removeEventListener("touchstart", f) }) // eslint-disable-line react-hooks/exhaustive-deps
  const follow = (px: number, py: number) => { const el = slip.current; if (!el) return; const q = seenAt(px, py), x = q[0], y = -q[1]; const left = touch ? 0 : Math.max(0, Math.min(w - 330, x + 32)), up = touch && -y > 190; el.style.transform = `translate(${left}px, ${touch ? (up ? -y - 176 : -y + 40) : Math.min(H - 170, Math.max(8, -y + 34))}px)` }
  useEffect(() => { // the newest message is on nobody's hand until it is asked for
    const s = st.current; if (!s || !now || s.grab || s.panel !== panel || (s.picked && s.picked.c.stops[s.picked.i]?.m?.id === now)) return
    for (const c of panel.cords) { const i = c.stops.findIndex((x) => x.m?.id === now); if (i >= 0) { s.pick(c, i); const k = Math.round(c.beads[i] * 31) * 3; follow(c.rope.p[k], c.rope.p[k + 1]); return } }
  }, [now, panel]) // eslint-disable-line react-hooks/exhaustive-deps
  const seen = panel.cords.flatMap((c: Cord) => (!ask.from || c.from === ask.from) && (!ask.to || c.to === ask.to) ? c.stops.map((x, i) => ({ c, i, ts: x.ts })) : []).sort((a, b) => a.ts - b.ts)
  if (!painter()) return <p className="cord-none">This browser cannot draw the panel. Everything on it is in the list below.</p>
  return <div className="cord-hold"><div className="cord-panel" data-form={panel.form} style={{ height: H }}>
    <canvas ref={ref} aria-hidden style={{ width: w, height: H, touchAction: "pan-y" }}
      onPointerDown={(e) => { if (flown) return; const [x, y] = place(e); if (st.current!.down(x, y)) { e.currentTarget.setPointerCapture(e.pointerId); follow(x, y) } }}
      onPointerMove={(e) => { if (flown) return; const [x, y] = place(e), cur = st.current!.move(x, y); follow(x, y); e.currentTarget.style.cursor = cur; if (!cur && !st.current!.grab) st.current!.pick(null, -1) }}
      onPointerUp={(e) => { if (flown) return; const [x, y] = place(e); st.current!.up(x, y) }}
      onPointerCancel={() => { const s = st.current!; if (s.grab) { s.grab.moved = 9; s.up(-1e4, 1e4) } s.pick(null, -1) }}
      onPointerLeave={() => { if (!st.current!.grab) st.current!.pick(null, -1) }} />
    {!flown && <div className="cord-sockets" role="group" aria-label={label}>{panel.sockets.map((s) => <Loop key={s.key} s={s} w={w} to={seenAt} lean={!!cam} form={panel.form} on={ask.from === s.id || ask.to === s.id} press={() => st.current!.touch(s)} />)}</div>}
    {!flown && panel.rest[0].x > 0 && !ask.from && !ask.to && <p className="cord-hint" style={{ top: seenAt(w / 2, panel.rest[0].y)[1] + (touch ? 60 : 78), left: 0, width: w }}>Join any two addresses</p>}
    <div ref={slip} className="cord-slip" data-on={!!at && !fly}>{at && <Slip s={at} m={at.m ?? detail ?? null} />}</div>
    {!fly && seen.length > 0 && <input className="cord-scrub" type="range" min={0} max={seen.length - 1} defaultValue={seen.length - 1} aria-label="Step through the messages" aria-valuetext={at ? said(at) : undefined}
      onChange={(e) => { const s = seen[+e.target.value]; if (!s) return; const p = s.c.rope.p; follow(p[48], p[49]); st.current!.pick(s.c, s.i) }} onKeyDown={(e) => { if (e.key === "Enter" && at) onSettle?.(at) }} onBlur={() => st.current?.pick(null, -1)} />}
  </div></div>
}

/** An address on the panel: its name where no cord goes, and a key over its loop. */
function Loop({ s, w, form, on, press, to, lean }: { s: Socket; w: number; to: (x: number, y: number) => [number, number]; lean: boolean; form: Panel["form"]; on: boolean; press: () => void }) {
  const name = s.name ?? shortId(s.id as `0x${string}`), left = s.side !== "right", tall = Math.max(s.hh * 2, 44), beside = form === "cross" && w >= 700
  const said = s.note ?? [s.sent && `${n(s.sent)} sent`, s.got && `${n(s.got)} received`].filter(Boolean).join(", ")
  const [l, y] = to(s.x - s.hw, s.y), r = to(s.x + s.hw, s.y)[0], top = to(s.x, s.y + s.hh)[1], foot = to(s.x, s.y - s.hh)[1], high = lean ? foot - top : tall
  const where = beside ? { left: left ? 0 : l, width: left ? r : w - l, top: y - high / 2, height: high } : { left: l - 6, width: r - l + 12, top: top - 6, height: foot - top + 12 }
  return <button type="button" aria-pressed={s.more ? undefined : on} data-side={left ? "left" : "right"} style={where} onClick={press} aria-label={s.more ? `${name}, ${said}. Show the next` : `${name}, ${s.kind}, ${n(s.sent)} sent, ${n(s.got)} received`}>
    <span className="cord-name" style={beside ? { width: left ? l - 16 : w - r - 16 } : { width: form === "rows" ? w * (left ? .5 : .6) - 22 : Math.min(172, w / 2 - 12) }}><b>{name}</b>{said && !lean && <span>{said}</span>}</span>
  </button>
}
const span = (s: Stop) => (s.te ? `${fmtDay(s.ts)}, ${fmtTime(s.ts)} to ${fmtTime(s.te)}` : fmtTime(s.ts))
const said = (s: Stop) => `${span(s)}, ${nameOf(s.from as never).name} to ${nameOf(s.to as never, true).name}, ${s.m ? OUTCOME[s.m.outcome] : plural(s.count, "message")}`
/** The slip of paper that follows the hand: the message under it, or how many there are. */
function Slip({ s, m }: { s: Stop; m: LiveMessage | null }) {
  return <><b className="cord-slip-time">{m && s.count === 1 ? fmtTime(m.ts) : span(s)}</b><span className="cord-slip-who">{nameOf(s.from as never).name} <i>to</i> {nameOf(s.to as never, true).name}</span>
    {s.count > 1 && <span>{plural(s.count, "message")}{s.failed ? `, ${s.failed === s.count ? "all" : n(s.failed)} failed` : ""}</span>}
    {m && <span>{s.count > 1 && "The last: "}{methodOf(m)}</span>}{(m || s.failed > 0) && s.count === 1 && <span>{m ? OUTCOME[m.outcome] : "Failed"}{m?.reason ? `. ${m.reason}` : ""}</span>}</>
}
