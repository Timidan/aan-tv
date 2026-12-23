import { useEffect, useId, useRef, type ReactNode } from "react"
import { MEANS, type Word } from "@/lib/plain"

/** Something to press that opens a small sheet beside it. */
export function Pop({ about, className, children }: { about: ReactNode; className: string; children: ReactNode }) {
  const id = useId(), button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLSpanElement>(null), wait = useRef(0), hover = useRef(false)
  useEffect(() => () => clearTimeout(wait.current), [])
  const enter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return
    clearTimeout(wait.current)
    if (e.currentTarget === button.current && !sheet.current?.matches(":popover-open")) wait.current = window.setTimeout(() => {
      if (!button.current || !sheet.current || document.querySelector(".lk-pop:popover-open, .lk-peek")) return
      sheet.current.showPopover({ source: button.current })
      hover.current = true
    }, 260)
  }
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return
    clearTimeout(wait.current)
    if (hover.current) wait.current = window.setTimeout(() => sheet.current?.hidePopover(), 160)
  }
  return <>
    <button ref={button} type="button" popoverTarget={id} className={className} onPointerEnter={enter} onPointerLeave={leave}
      onPointerDown={() => clearTimeout(wait.current)} onClick={(e) => {
        clearTimeout(wait.current)
        if (hover.current) { e.preventDefault(); hover.current = false }
      }}>{children}</button>
    <span ref={sheet} id={id} onPointerEnter={enter} onPointerLeave={leave} popover="auto" role="note" className="lk-pop"
      onBeforeToggle={(e) => {
        if (e.newState !== "open" || !button.current) { hover.current = false; return }
        const r = button.current.getBoundingClientRect(), wide = Math.min(320, innerWidth - 32), up = innerHeight - r.bottom < 180 && r.top > 180, s = e.currentTarget.style
        s.left = `${scrollX + Math.max(16, Math.min(r.left, innerWidth - wide - 16))}px`
        s.top = `${scrollY + (up ? r.top - 8 : r.bottom + 8)}px`
        s.translate = up ? "0 -100%" : "none"
      }}>{about}</span>
  </>
}

/** A word that explains itself: press it for one plain sentence. Mark a word once per page. */
export const Term = ({ word, children }: { word: Word; children: ReactNode }) => <Pop about={MEANS[word]} className="lk-term">{children}</Pop>
