import { useEffect, useState } from "react"

/** The mark's parts on a 24 grid, each a solid shape of its own so that it can move: a socket, a plug with its pin, and
 *  the message between them. The one place the shape lives; public/brand/mark.svg holds the same parts by name. */
const MARK = {
  socket: "M11.4 2.018A10 10 0 1 0 11.4 21.982V16.46A4.5 4.5 0 1 1 11.4 7.54Z",
  half: "M12.6 2.018A10 10 0 0 1 12.6 21.982Z",
  pin: "M13 10.8H9.3a1.2 1.2 0 0 0 0 2.4H13Z",
  message: "M12.6 9.7h4.6v4.6h-4.6Z",
  cord: "M21 12C28 12 30 12.8 38 12.8S49 11.4 57 11.4 68 12 78 12 100 12.4 118 12H280",
}

/** `move` plays once, by the rules in look.css: "open" plugs it in, "pass" lets a message through. The home link lifts it
 *  when pointed at. Below 20 px the pin is left out. */
export function Mark({ className = "", mono = false, size = 38, move }: { className?: string; mono?: boolean; size?: number; move?: "open" | "pass" }) {
  const lead = mono ? "currentColor" : "var(--lead)"
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={`mk inline-block shrink-0 ${move ? `mk-${move}` : ""} ${className}`} aria-hidden>
      <path className="mk-socket" d={MARK.socket} />
      <g className="mk-plug">
        {move === "open" && <path className="mk-cord" d={MARK.cord} pathLength={100} />}
        <path d={MARK.half} />
        {size >= 20 && <path d={MARK.pin} />}
        <path className="mk-message" d={MARK.message} fill={lead} />
        {move === "pass" && <path className="mk-next" d={MARK.message} fill={lead} />}
      </g>
    </svg>
  )
}

/** The header's mark: a message passes through it when one reaches Vara (lib/live.ts says so), and at no other time. */
export function LiveMark() {
  const [beat, setBeat] = useState(0)
  useEffect(() => {
    const on = () => setBeat((n) => n + 1)
    addEventListener("aan:message", on)
    return () => removeEventListener("aan:message", on)
  }, [])
  return <Mark key={beat} move={beat ? "pass" : undefined} />
}

/** The first visit to the landing page on a device: the mark plugs itself in, then the page shows. index.html covers the
 *  page before the first paint and decides whether this plays. A tap, a key or scrolling ends it. */
export function Opening() {
  const [on, setOn] = useState(() => "opening" in document.documentElement.dataset)
  useEffect(() => {
    if (!on) return
    delete document.documentElement.dataset.opening
    const end = () => setOn(false), t = setTimeout(end, 1900), ways = ["keydown", "pointerdown", "wheel"] as const
    for (const w of ways) addEventListener(w, end, { passive: true })
    return () => { clearTimeout(t); for (const w of ways) removeEventListener(w, end) }
  }, [on])
  if (!on) return null
  return (
    <div className="mk-opening" aria-hidden>
      <Mark move="open" className="mk-big" />
      <span className="mk-word">{[..."AAN-TV"].map((c, i) => <i key={i} style={{ animationDelay: `${900 + i * 55}ms` }}>{c}</i>)}</span>
    </div>
  )
}
