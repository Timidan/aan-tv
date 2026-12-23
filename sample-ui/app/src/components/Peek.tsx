import { useEffect, useRef, useState } from "react"
import { useLocation } from "react-router"
import { Party } from "@/components/between"
import { Ago, Num } from "@/components/live"
import { Button, Facts, Skeleton } from "@/look"
import { dollars, n, varaNumber } from "@/lib/data"
import { useHead } from "@/lib/heart"
import { useLive, type AddressView, type Hex, type LiveStatus } from "@/lib/live"

const LINKS = 'a[href^="/address/0x"], a[href^="/programs/0x"]'

/** Leave only the links that can actually open a card to Peek. */
export function peekLink(el: Element) {
  const link = el.closest(LINKS), id = link?.getAttribute("href")!.match(/0x[0-9a-f]{64}/)?.[0] as Hex | undefined
  return link && id && !location.pathname.includes(id) ? { link, id } : null
}

/** Beside any address the pointer rests on: who it is, what it holds and what it did. One card for the whole site; its page says the same to those without a pointer. */
export function Peek() {
  const [on, setOn] = useState<{ id: Hex; box: DOMRect } | null>(null), shown = useRef(false), { pathname } = useLocation()
  useEffect(() => { shown.current = !!on }, [on])
  useEffect(() => {
    let wait = 0
    const shut = () => { clearTimeout(wait); setOn(null) }
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return
      const at = e.target as Element, target = peekLink(at)
      clearTimeout(wait)
      if (at.closest?.(".lk-peek")) return
      if (target) wait = window.setTimeout(() => {
        if (!document.querySelector(".lk-pop:popover-open, .lk-tip:popover-open")) setOn({ id: target.id, box: target.link.getBoundingClientRect() })
      }, shown.current ? 140 : 420)
      else if (shown.current) wait = window.setTimeout(shut, 180)
    }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") shut() }
    addEventListener("pointerover", over); addEventListener("scroll", shut, { passive: true, capture: true }); addEventListener("keydown", key)
    return () => { clearTimeout(wait); removeEventListener("pointerover", over); removeEventListener("scroll", shut, true); removeEventListener("keydown", key) }
  }, [])
  useEffect(() => setOn(null), [pathname])
  return on && <Card key={on.id} {...on} />
}

function Card({ id, box }: { id: Hex; box: DOMRect }) {
  const { data: a, error } = useLive<AddressView>(`/address/${id}`), status = useLive<LiveStatus>("/status").data, head = useHead(), [said, setSaid] = useState("")
  const up = innerHeight - box.bottom < 260 && box.top > 260, held = a?.balance ? varaNumber(a.balance) : null
  return <aside className="lk-peek" aria-hidden style={{ left: Math.max(12, Math.min(box.left, innerWidth - 312)), ...(up ? { bottom: innerHeight - box.top + 8 } : { top: box.bottom + 8 }) }}>
    <p><b><Party id={id} asProgram={a?.kind === "program"} /></b><span>{a?.kind === "program" ? "Program" : a?.kind === "wallet" ? "Wallet" : ""}</span></p>
    {error && !a ? <p>It could not be read just now.</p> : !a ? <Skeleton h={92} /> : <>
      {a.known && <p>{a.known.what}</p>}
      <Facts rows={[
        ["Holds", held === null ? "Not read" : <><Num>{`${n(held)} VARA`}</Num>{held >= 1 && dollars(held) && <small> {dollars(held)}</small>}</>],
        ["Messages", `${n(a.sent)} sent, ${n(a.received)} received`],
        a.last_block !== null && head && status?.block_ms ? ["Last one", <Ago key="at" ts={head.ts - (head.block - a.last_block) * status.block_ms} />] : null,
      ]} />
    </>}
    <Button size="small" tabIndex={-1} onClick={() => navigator.clipboard.writeText(id).then(() => setSaid("Copied"), () => setSaid("Could not copy"))}>{said || "Copy the address"}</Button>
  </aside>
}
