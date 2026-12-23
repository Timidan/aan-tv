// The day's panel, flown over on scroll and set down flat to be used. The names and the words over it are the page's own text, so they stay sharp however near the camera goes.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { NONE, PanelView, calm, flowsFrom, flowsOf, lay, painter, unit, useCordTheme, useWidth, type Ask, type Panel, type Stage, type Stop, type V3 } from "@/cord"
import { project } from "@/cord/stage"
import { nameOf, useNamesRead } from "@/components/between/names"
import { Button } from "@/look"
import { fmtTime, n, plural } from "@/lib/data"
import type { LiveMessage, Pairs } from "@/lib/live"
import { Term } from "@/components/Term"
import { LONG, busiest, fly, looseOf, type Ride, type Told, type Where } from "./ride"
import { deed } from "./programs/sentence"

/** False where the camera cannot move: less motion asked for, or no WebGL2 to draw it with. */
const moves = () => !calm() && !!painter()?.canvas
const BIG = 4 // the names are set this many times too large and shrunk, so that near the camera they are still letters
const total = (c: { stops: Stop[] }) => c.stops.reduce((a, s) => a + s.count, 0)

export function Flight({ pairs, messages, children }: { pairs: Pairs; messages: LiveMessage[] | null; children: ReactNode }) {
  const page = useWidth(), w = Math.min(page, 2560), theme = useCordTheme(), names = useNamesRead(), [ask, setAsk] = useState<Ask>(NONE), [still] = useState(() => !moves())
  const phone = w < 700
  const panel = useMemo(() => {
    const kind = new Map(pairs.parties.map((x) => [x.id as string, x.kind]))
    return lay(messages ? flowsOf(messages) : flowsFrom(pairs), { w, theme, from: pairs.from_ts, to: pairs.to_ts, form: phone ? "rows" : "cross",
      kind: (id) => kind.get(id) ?? "wallet", name: (id) => { const x = nameOf(id, kind.get(id) === "program"); return x.named ? x.name : null } })
  }, [pairs, messages, w, theme, names]) // eslint-disable-line react-hooks/exhaustive-deps
  const main = busiest(panel), loose = looseOf(panel), stops: Told[] = main ? ["wallet", "band", "program", ...(loose ? ["loose" as const] : [])] : []
  const vh = useHeight(), hello = useRef<HTMLDivElement>(null), [top, setTop] = useState(phone ? 420 : 260), h = Math.max(panel.h, vh)
  useEffect(() => { const e = hello.current; if (!e) return; const o = new ResizeObserver(() => setTop(e.offsetTop + e.offsetHeight + (innerWidth < 700 ? 14 : 36))); o.observe(e); return () => o.disconnect() }, [still])

  const box = useRef<HTMLDivElement>(null), over = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), ride = useRef<Ride>(null!), [where, setWhere] = useState<Where>({ p: 0, told: null, stop: null })
  ride.current = { panel, w, vh, h, top, stops } // eslint-disable-line react-hooks/refs
  const onFly = useCallback((s: Stage) => {
    const r = ride.current, el = box.current, got = fly(s, r, el ? -el.getBoundingClientRect().top : 0), H = r.h
    over.current?.style.setProperty("--gone", String(Math.min(1, got.where.p / .07)))
    setWhere((was) => (was.told === got.where.told && was.stop === got.where.stop && (was.p >= 1) === (got.where.p >= 1) ? was : got.where))
    if (tags.current && got.fly) {
      const m = project(got.fly.cam, r.w, H), row = (i: number): [number, number, number] => [(m[i * 4] * .5 + m[i * 4 + 3] * .5) * r.w, (m[i * 4 + 3] * .5 - m[i * 4 + 1] * .5) * H, m[i * 4 + 3]], X = row(0), Y = row(1), O = row(3), c = got.fly.cam, lie = r.w < 700 ? 34 * (1 - unit([0, 1, 2].map((k) => c.eye[k] - c.look[k]) as V3)[2]) : 0 // lying back, a loop hides what is right behind it
      ;[...tags.current.children].forEach((node, i) => {
        const t = node as HTMLElement, s = r.panel.sockets[i]; if (!s) return
        const x = +t.dataset.x!, y = +t.dataset.y! + lie, o = [0, 1, 2].map((k) => X[k] * x + Y[k] * y + O[k]); t.style.visibility = o[2] > 40 ? "" : "hidden"
        t.style.transform = `matrix3d(${[X[0] / BIG, X[1] / BIG, 0, X[2] / BIG, -Y[0] / BIG, -Y[1] / BIG, 0, -Y[2] / BIG, 0, 0, 1, 0, o[0], o[1], 0, o[2]].map((v) => v / o[2]).join()})`
      })
    }
    return got.fly
  }, [])
  // the camera is asked again when the panel or the window changes, not only on scroll
  useEffect(() => { dispatchEvent(new Event("scroll")) }, [panel, vh, top])

  const say = (key: Told): ReactNode => {
    const c = main!, who = nameOf(c.from!).name, prog = nameOf(c.to!, true).name, each = !!messages
    if (key === "wallet") return <><p>This loop is a <Term word="wallet">wallet</Term>. A cord is what it sent to one address.</p><p>{who} sent {plural(total(c), "message")} in the last day.</p></>
    if (key === "band") return <p>{each ? <>Each yellow band is one <Term word="message">message</Term>.</> : "Each yellow band is a few minutes of messages."}</p>
    if (key === "program") return <><p>It runs into a <Term word="program">program</Term>: software that lives on Vara and answers.</p><p>This one is {prog}.{c.end === "answered" && " The ring in its own colour says that it answered."}</p></>
    const l = loose!; return l.end === "failed" ? <><p>A loose end is a message that failed.</p><p>{nameOf(l.from!).name} sent {total(l) === 1 ? "this one" : `${n(total(l))} that failed`} in the last day.</p></>
      : <><p>This end lies loose: a program wrote to a wallet, and a wallet does not answer by itself.</p><p>None of the day's messages failed.</p></>
  }
  const at = where.stop
  const asked = ask.from || ask.to
  const board = `/board?${new URLSearchParams([["sender", ask.from], ["recipient", ask.to]].filter((e): e is [string, string] => !!e[1]))}`
  const found = panel.cords.filter((c) => (!ask.from || c.from === ask.from) && (!ask.to || c.to === ask.to)).reduce((a, c) => a + total(c), 0)
  const view = <PanelView panel={panel} ask={ask} onAsk={setAsk} height={still ? undefined : h} fly={still ? undefined : onFly} label="Addresses and the messages between them" />
  const answer = asked && <div className="fl-asked" role="status"><p>{found ? plural(found, "message") : "No message"} {ask.from && `from ${nameOf(ask.from).name} `}{ask.to && `to ${nameOf(ask.to).name} `}in the last day.</p><Button size="small" to={board}>{found ? "Read them on the board" : "Look further back"}</Button><Button size="small" kind="quiet" onClick={() => setAsk(NONE)}>Clear</Button></div>
  const width = { width: w, marginInline: "auto" }

  if (still) return <section className="fl-still" id="moving" aria-label="Messages on Vara"><div className="fl-hello">{children}</div><div style={width}>{view}</div>{answer}<ul className="fl-legend">{stops.map((k) => <li key={k}>{say(k)}</li>)}</ul></section>
  return <section className="fl" ref={box} style={{ height: vh * LONG(stops) + h }} aria-label="Messages on Vara">
    <div className="fl-hold" style={{ height: h }}>
      <div style={width}>{view}</div>
      {where.p < 1 && <div className="fl-names" ref={tags} aria-hidden style={{ ...width, left: `calc(50% - ${w / 2}px)` }}>{panel.sockets.map((s) => <Tag key={s.key} s={s} w={w} phone={phone} />)}</div>}
      <div className="fl-over" ref={over} style={{ height: vh }}>
        <div className="fl-hello" ref={hello}>{children}</div>
        {stops.map((k) => <div key={k} className="fl-say" data-on={where.told === k || undefined}>{say(k)}
          {k === "band" && at && <div className="fl-now"><b>{fmtTime(at.ts)}</b><span>{at.m ? <>{deed(at.m, nameOf(at.m.to, true).name)}</> : plural(at.count, "message")}</span></div>}</div>)}
      </div>
    </div>
    <div id="moving" className="fl-end" tabIndex={-1}>{answer}</div>
  </section>
}

/** A name lying on the panel, where the flat panel has it too. */
function Tag({ s, w, phone }: { s: Panel["sockets"][number]; w: number; phone: boolean }) {
  const left = s.side !== "right", said = s.note ?? [s.sent && `${n(s.sent)} sent`, s.got && `${n(s.got)} received`].filter(Boolean).join(", ")
  const x = phone ? (left ? 16 : w - 16) : left ? s.x - s.hw - 16 : s.x + s.hw + 16, y = phone ? s.y + s.hh + 7 : s.y
  return <div data-x={x} data-y={y}><span data-side={left ? "left" : "right"} data-over={phone || undefined}><b>{s.name ?? nameOf(s.id).name}</b>{said && <i>{said}</i>}</span></div>
}
function useHeight() { // the height a phone has when its bars are shown, so that they never move the camera
  const [h, set] = useState(() => innerHeight); useEffect(() => { let was = innerWidth; const f = () => { if (innerWidth !== was || Math.abs(innerHeight - h) > 160) { was = innerWidth; set(innerHeight) } }; addEventListener("resize", f); return () => removeEventListener("resize", f) }, [h]); return h
}
