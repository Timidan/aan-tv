import { useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { readLive, useLive, type LiveProgram, type Page } from "@/lib/live"

/** The chain's own states of a program, as the dossiers word them. */
export const STATUS: Record<LiveProgram["status"], string> = { active: "Running", exited: "Finished by itself", terminated: "Stopped for good" }

/** A cursor list: the first page, then one more at a time. A new path starts over, and until it answers the old rows stay. */
export function usePages<T>(path: string | null) {
  const first = useLive<Page<T>>(path)
  const [rest, setRest] = useState<{ path: string | null; items: T[]; next: number | null; busy?: boolean; error?: string }>()
  const held = rest && rest.path === path ? rest : null
  const next = !first.fresh ? null : held ? held.next : first.data?.next ?? null
  const more = async () => {
    if (held?.busy) return
    const items = held?.items ?? []
    setRest({ path, items, next, busy: true })
    const got = await readLive<Page<T>>(`${path}${path!.includes("?") ? "&" : "?"}before=${next}`).catch((e: Error) => e)
    setRest((now) => (now?.path !== path ? now : got instanceof Error ? { path, items, next, error: got.message } : { path, items: [...items, ...got.items], next: got.next }))
  }
  return { ...first, items: [...(first.data?.items ?? []), ...(held?.items ?? [])], total: first.data?.total ?? null, next, more, busy: !!held?.busy, moreError: held?.error }
}

/** The tab in the URL hash, so a link opens on the right one; the ids of older links map onto tabs. */
export function useTab(tabs: string[], aliases: Record<string, string>) {
  const { hash } = useLocation(), navigate = useNavigate()
  const from = (h: string) => { const k = h.replace(/^#/, ""); return tabs.includes(k) ? k : aliases[k] ?? tabs[0]! }
  const [tab, setTab] = useState(() => from(hash))
  useEffect(() => { setTab(from(hash)) }, [hash]) // eslint-disable-line react-hooks/exhaustive-deps
  return [tab, (v: string) => { setTab(v); navigate(`#${v}`, { replace: true }) }] as const
}
