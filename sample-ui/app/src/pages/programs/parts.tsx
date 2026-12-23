import { useEffect } from "react"
import { Link, useLocation, useNavigationType } from "react-router"
import { actorPath, programPath } from "@/lib/data"
import { focusPart, opened } from "@/lib/place"

/** Its own page when it is registered, else its address page. */
export const pathOf = (id: string, asProgram = false) => (asProgram ? programPath(id) : null) ?? actorPath(id) ?? `/address/${id}`

/** An address by its name, one link. */
export function Who({ id, name, asProgram = false }: { id: string; name: string; asProgram?: boolean }) {
  return <Link to={pathOf(id, asProgram)} className="[overflow-wrap:anywhere] underline-offset-4 hover:underline">{name}</Link>
}

/** Brings the reader to what the hash names, unfolding what hides it. `aliases` maps the ids of older links. */
export function useAnchor(ready: boolean, aliases: Record<string, string>) {
  const { hash, key } = useLocation(), type = useNavigationType()
  useEffect(() => {
    const k = hash.slice(1), el = ready && k ? document.getElementById(aliases[k] ?? k) : null
    if (!el) return
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true
    for (const d of el.querySelectorAll<HTMLDetailsElement>(":scope > details")) d.open = true
    if (!opened(type, key)) return
    focusPart(el)
    const frame = requestAnimationFrame(() => el.scrollIntoView({ block: "start" }))
    return () => cancelAnimationFrame(frame)
  }, [ready, hash, key]) // eslint-disable-line react-hooks/exhaustive-deps
}
