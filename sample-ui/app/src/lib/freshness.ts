import { useSyncExternalStore } from "react"
import { CAPTURE_ID, fetchJson } from "./api"

export type Current = { capture_id: string; captured_at?: string; age_seconds?: number; refresh?: { state: string; finished_at?: string } | null }
type State = { latest: Current | null; checkedAt: number | null; checking: boolean; error: string | null }

/* One poll for the whole page. Every component that shows freshness reads this store, so a dashboard with a banner and
   a header asks the API once a minute, not once per component. Nothing here animates and nothing is manufactured: the
   labels move because a request came back, or because the clock moved on a real timestamp. */

const EVERY = 60_000
const CLOCK = 10_000

let state: State = { latest: null, checkedAt: null, checking: false, error: null }
const listeners = new Set<() => void>()
let poll: ReturnType<typeof setInterval> | null = null
let clock: ReturnType<typeof setInterval> | null = null
let inFlight = false

const emit = () => { for (const l of listeners) l() }
const set = (next: Partial<State>) => { state = { ...state, ...next }; emit() }

async function check() {
  if (inFlight || document.hidden) return
  inFlight = true
  set({ checking: true })
  try {
    const latest = await fetchJson<Current>("/v1/explorer/current")
    set({ latest, checkedAt: Date.now(), checking: false, error: null })
  } catch (e) {
    set({ checking: false, error: (e as Error).message })
  } finally {
    inFlight = false
  }
}

/** Ask again as soon as the tab is looked at: a dashboard left open overnight is checked on sight, not 500 times. */
const onShow = () => { if (!document.hidden) void check() }

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    void check()
    poll = setInterval(check, EVERY)
    clock = setInterval(emit, CLOCK)   // moves the "checked N ago" label between requests; it reads the clock, it does not fetch
    document.addEventListener("visibilitychange", onShow)
    window.addEventListener("focus", onShow)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      if (poll) clearInterval(poll)
      if (clock) clearInterval(clock)
      poll = clock = null
      document.removeEventListener("visibilitychange", onShow)
      window.removeEventListener("focus", onShow)
    }
  }
}

export function useFreshness() {
  const s = useSyncExternalStore(subscribe, () => state, () => state)
  return {
    ...s,
    /** an accepted capture newer than the one this page is reading */
    newer: !!s.latest && s.latest.capture_id !== CAPTURE_ID,
    /** the upstream refresh that produced the current capture says it failed */
    failed: s.latest?.refresh?.state === "failed",
  }
}

/** Re-render on the store's clock, for a label that shows an age. Reads the clock; never fetches. */
export function useClock() { return useSyncExternalStore(subscribe, () => state.checkedAt, () => state.checkedAt) }

/** "checked just now" for the first ten seconds, then seconds, then minutes: the age of our last request, not of the data. */
export function since(at: number | null) {
  if (at === null) return "not checked yet"
  const secs = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (secs < 10) return "checked just now"
  if (secs < 90) return `checked ${secs} s ago`
  return `checked ${Math.round(secs / 60)} min ago`
}
