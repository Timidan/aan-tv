import { useCallback, useEffect, useRef, useState } from "react"
import { fetchJson, keepReading, LIVE_ORIGIN } from "./api"
import { along, hear, hearTurns, type Head } from "./heart"
import type { Hex, Rows, Turns } from "./live-types"

export type * from "./live-types"

export const readLive = <T,>(path: string, signal?: AbortSignal) => fetchJson<T>(`${LIVE_ORIGIN}/v1/live${path}`, signal)
export type Read = typeof readLive

/* The last answers: a page that is opened again is there at once, also without a connection. It is read anew all the same. */
const seen = new Map<Read, Map<string, unknown>>()
function remember(from: Read, path: string, data: unknown) {
  const known = seen.get(from) ?? new Map<string, unknown>()
  known.delete(path); seen.set(from, known.set(path, data))
  if (known.size > 60) known.delete(known.keys().next().value!)
}

/** A reading from /v1/live. While a new path loads, the last answer stays on screen (`fresh` is false), so a drag never
 *  blanks the page. A read that fails is tried again until it works. `every` re-reads on a timer while the tab is visible; `again()` re-reads now. A failed re-read keeps
 *  the data and sets `error` and the HTTP `status`. `from` swaps the reader, for a page that shows fixtures. */
export function useLive<T>(path: string | null, every?: number, from: Read = readLive) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null; status: number | null }>({ path: null, data: null, error: null, status: null })
  const now = useRef(() => {})
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const read = () => from<T>(path, controller.signal)
      .then((data) => { remember(from, path, data); setState({ path, data, error: null, status: null }) }, (error: Error & { status?: number }) => {
        if (!controller.signal.aborted) setState((s) => ({ path, data: s.path === path ? s.data : (seen.get(from)?.get(path) as T) ?? null, error: error.message, status: error.status ?? null }))
        throw error
      })
    const reading = keepReading(read)
    now.current = () => void reading.now()
    const timer = every ? setInterval(() => { if (!document.hidden) void reading.now() }, every) : undefined
    return () => { reading.stop(); controller.abort(); clearInterval(timer); now.current = () => {} }
  }, [path, every, from])
  const again = useCallback(() => now.current(), [])
  const known = path && state.path !== path ? seen.get(from)?.get(path) as T | undefined : undefined, held = known === undefined ? state : { path, data: known, error: null, status: null }
  const fresh = held.path === path
  return { data: path ? held.data : null, error: fresh ? held.error : null, status: fresh ? held.status : null, fresh, loading: !!path && !fresh, again }
}

/** While another time or choice is being read, the last answers that belong together, with the words that name them: never the old numbers under a new name. The second value says that this is so. */
export function useTogether<T>(now: T, ready: boolean): readonly [T, boolean] {
  const kept = useRef<T | null>(null)
  if (ready) kept.current = now // eslint-disable-line react-hooks/refs
  return [kept.current ?? now, !ready && kept.current !== null] // eslint-disable-line react-hooks/refs
}

/** Calls back for everything after rev `after` (null keeps it shut): by stream, by pages after a break too long to replay, by pages once a minute when a stream is refused. */
export function useStream(events: Partial<Record<"message" | "activity" | "head", (data: never) => void>>, after: number | null) {
  const latest = useRef(events)
  useEffect(() => { latest.current = events })
  useEffect(() => {
    if (after === null) return
    const at = { message: after, activity: after }
    let source: EventSource | undefined, timer: ReturnType<typeof setInterval> | undefined, shut = false
    // true when nothing more is left to read
    const missed = async () => {
      // ponytail: five pages a kind hold a thousand rows a turn; a longer break is caught up a minute at a time
      for (const name of ["message", "activity"] as const) for (let i = 0; ; i++) {
        const page = await readLive<Rows<never>>(`/${name === "message" ? "messages" : "activity"}?after=${at[name]}&limit=200`)
        if (shut) return false
        for (const item of page.items) latest.current[name]?.(item)
        const more = page.next !== null && page.items.length === 200
        at[name] = more ? page.next! : page.rev
        if (!more) break
        if (i === 4) return false
      }
      return true
    }
    const poll = () => { if (!shut) timer ??= setInterval(() => { if (!document.hidden) void missed().catch(() => {}) }, 60000) }
    const open = () => {
      source = new EventSource(`${LIVE_ORIGIN}/v1/live/stream?after=${Math.min(at.message, at.activity)}`)
      for (const name of ["message", "activity", "head"] as const) source.addEventListener(name, (e) => { at.message = at.activity = Number((e as MessageEvent).lastEventId) || at.message; const data = JSON.parse((e as MessageEvent).data) as never; latest.current[name]?.(data); if (name === "message") dispatchEvent(new Event("aan:message")); if (name === "head") hear(data as Head) })
      source.addEventListener("turns", (e) => hearTurns(JSON.parse((e as MessageEvent).data) as Turns))
      source.addEventListener("reload", () => { source!.close(); void missed().then((done) => (done ? open() : poll()), poll) })
      // closed for good is a refusal; while it is only connecting the browser is already trying again
      source.onerror = () => { if (source!.readyState === EventSource.CLOSED) poll() }
    }
    const back = along()
    open()
    return () => { shut = true; source?.close(); clearInterval(timer); back() }
  }, [after])
}

export const shortId = (id: Hex) => `${id.slice(0, 6)}…${id.slice(-4)}`

/** How much of a stretch of blocks has been read. */
export const readOf = (p: { from_block: number; to_block: number; read: { from_block: number; to_block: number }[] }) => (!p.read.some((r) => r.to_block >= p.from_block && r.from_block <= p.to_block) ? "none" : p.read.some((r) => r.from_block <= p.from_block && r.to_block >= p.to_block) ? "all" : "some")
