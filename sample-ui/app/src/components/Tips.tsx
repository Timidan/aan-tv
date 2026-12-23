import { useEffect, useId, useRef } from "react"
import { peekLink } from "./Peek"

const plain = (s: string | null) => (s ?? "").replace(/\s+/g, " ").toLowerCase()

/** One slip in the top layer, even for a target inside a dialog. */
export function Tips() {
  const slip = useRef<HTMLDivElement>(null), id = useId()
  useEffect(() => {
    const tip = slip.current!, events = new AbortController(), opts = { signal: events.signal, capture: true }
    let at: Element | null = null, focus: Element | null = null, before: string | null = null, wait = 0, leave = 0, last = -Infinity
    const close = () => {
      clearTimeout(leave)
      if (!at) return
      clearTimeout(wait)
      document.removeEventListener("pointermove", rest, true)
      if (focus) {
        if (before === null) focus.removeAttribute("aria-describedby")
        else focus.setAttribute("aria-describedby", before)
      }
      if (tip.matches(":popover-open")) { tip.hidePopover(); last = performance.now() }
      at = focus = null
    }
    const find = (el: Element) => {
      const hit = el.closest("[data-tip]")
      return hit && !el.closest("button[popovertarget], .lk-pop, .lk-peek") && !peekLink(el) ? hit : null
    }
    const show = () => {
      document.removeEventListener("pointermove", rest, true)
      const lines = at?.getAttribute("data-tip")?.split("\n") ?? []
      if (at && plain(at.textContent).includes(plain(lines[0] ?? ""))) lines.shift() // it says so already
      const text = lines.join("\n")
      if (!at?.isConnected || !text || document.querySelector(".lk-pop:popover-open, .lk-peek")) return close()
      tip.textContent = text
      tip.showPopover()
      const r = at.getBoundingClientRect(), { width, height } = tip.getBoundingClientRect()
      tip.style.left = `${Math.max(8, Math.min(r.left + (r.width - width) / 2, innerWidth - width - 8))}px`
      tip.style.top = `${Math.max(8, Math.min(r.top >= height + 16 ? r.top - height - 8 : r.bottom + 8, innerHeight - height - 8))}px`
      if (document.activeElement && document.activeElement !== document.body && (document.activeElement.contains(at) || at.contains(document.activeElement))) {
        focus = document.activeElement
        before = focus.getAttribute("aria-describedby")
        focus.setAttribute("aria-describedby", before ? `${before} ${id}` : id)
      }
    }
    function rest() { clearTimeout(wait); wait = window.setTimeout(show, 220) }
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse" || e.buttons) return
      const next = tip.contains(e.target as Element) ? at : find(e.target as Element)
      clearTimeout(leave)
      if (at === next) return
      if (!next && tip.matches(":popover-open")) { leave = window.setTimeout(close, 140); return } // time to reach the slip
      close()
      at = next
      if (!at) return
      if (performance.now() - last < 350) show()
      else { rest(); document.addEventListener("pointermove", rest, opts) }
    }, opts)
    document.addEventListener("pointerout", (e) => {
      if (e.pointerType === "mouse" && !(e.relatedTarget instanceof Element)) close()
    }, opts)
    document.addEventListener("pointerdown", (e) => {
      const el = e.target as Element, open = tip.matches(":popover-open")
      close()
      if (!open && e.pointerType === "touch" && !el.closest("a, button") && (at = find(el))) show()
    }, opts)
    document.addEventListener("focusin", (e) => {
      const el = e.target as Element
      if (!el.matches(":focus-visible")) return
      close()
      const child = el.matches("a, button") && el.querySelector("[data-tip]")
      at = find(el) ?? (child ? find(child) : null)
      if (at) show()
    }, opts)
    document.addEventListener("focusout", () => { if (focus) close() }, opts)
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close() }, opts)
    document.addEventListener("beforetoggle", (e) => { if ((e.target as Element).matches(".lk-pop")) close() }, opts)
    document.addEventListener("scroll", close, opts)
    window.addEventListener("resize", close, opts)
    return () => { events.abort(); close() }
  }, [id])
  return <div id={id} ref={slip} popover="manual" className="lk-tip" role="tooltip" />
}
