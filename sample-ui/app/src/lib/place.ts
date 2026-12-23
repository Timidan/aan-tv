import { useLayoutEffect, useRef } from "react"
import { useLocation, useNavigationType, type NavigationType } from "react-router"

/* Where the reader was on each page of this tab. The browser's own way back moves before the numbers of a page have come, while the page is still short, so it lands in the wrong place. */
const KEPT = "aan-places"
const places: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem(KEPT) ?? "{}") } catch { return {} } })()
history.scrollRestoration = "manual"
addEventListener("pagehide", () => { try { sessionStorage.setItem(KEPT, JSON.stringify(places)) } catch { /* a reload then starts at the top */ } })

/* the page the tab was opened at has no key of its own; a reload of it, or a way back to it, is not an opening */
let first = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "navigate"
/** Whether a page was opened, and not returned to by back, forward or a reload. */
export const opened = (type: NavigationType, key: string) => type !== "POP" || (first && key === "default")

/** Gives the keyboard to a part of the page, so that the next Tab goes on from there. */
export function focusPart(part: HTMLElement) {
  if (!part.hasAttribute("tabindex")) part.tabIndex = -1
  part.focus({ preventScroll: true })
}
/* a page that draws its frame again when its numbers come hands the keyboard on to the new frame */
let held = false
addEventListener("focusin", (e) => { held = (e.target as Element).id === "main" })
export const holdPlace = (main: HTMLElement | null) => { if (main && held && document.activeElement === document.body) focusPart(main) }

/** The page the reader was on before this one: what a report is most likely about. Known once a page has been drawn. */
export let cameFrom: string | null = null

/** A page that is opened starts at its top, or at the part its link names; one that is returned to stands where the reader left it. */
export function usePlace() {
  const { pathname, search, hash, key } = useLocation(), type = useNavigationType(), id = key + hash, seen = useRef<{ id: string; pathname: string; from?: string }>(null), here = useRef("")
  useLayoutEffect(() => { if (here.current && here.current.split("?")[0] !== pathname) cameFrom = here.current; here.current = pathname + search }, [pathname, search])
  useLayoutEffect(() => {
    if (seen.current?.id !== id) { first &&= !seen.current; seen.current = { id, pathname, from: seen.current?.pathname } }
    const { from } = seen.current, moved = from !== pathname, y = opened(type, key) ? undefined : places[id], part = hash.slice(1)
    const gone = new AbortController(), { signal } = gone, follow = () => addEventListener("scroll", () => { places[id] = scrollY }, { passive: true, signal })
    // what was pressed may be gone, with the page or with the list it stood in
    const main = document.getElementById("main")
    if (main && from && (moved || document.activeElement === document.body)) focusPart(main)
    if (from && moved && y === undefined) scrollTo(0, 0)
    if (y === undefined && !(part && (moved || type === "PUSH"))) { places[id] = scrollY; follow(); return () => gone.abort() }

    // the page grows while its numbers come, so it goes there again each time, until the reader moves or four seconds have passed
    let there = false
    const go = () => {
      if (y !== undefined) return scrollTo(0, y)
      const x = document.getElementById(part)
      if (x && !there) { there = true; focusPart(x) }
      x?.scrollIntoView({ block: "start" })
    }
    const watch = new ResizeObserver(go), settle = () => { if (signal.aborted) return; watch.disconnect(); clearTimeout(timer); for (const act of ACTS) removeEventListener(act, settle); follow() }, timer = setTimeout(settle, 4_000)
    go(); watch.observe(document.body)
    for (const act of ACTS) addEventListener(act, settle, { passive: true, signal })
    return () => { gone.abort(); watch.disconnect(); clearTimeout(timer) }
  }, [id, key, hash, pathname, type])
}
const ACTS = ["wheel", "touchstart", "pointerdown", "keydown"]
