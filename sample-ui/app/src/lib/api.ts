import { useEffect, useState } from 'react'

/** Where /v1/live is asked: the live server itself on the real site (vercel.json names it), this origin's proxy elsewhere. */
export const LIVE_ORIGIN: string = import.meta.env.VITE_LIVE_ORIGIN ?? ''

export let CAPTURE_ID = ''
/** true when the id came from a ?capture= link rather than /current */
export let CAPTURE_PINNED = false
export const setCapture = (id: string, pinned = false) => { if (!/^capture_[a-f0-9]{64}$/.test(id)) throw new Error('Invalid capture id'); CAPTURE_ID = id; CAPTURE_PINNED = pinned }
/** true when the API was away and the page opened with the figures that were published with the site (last-good.mjs) */
export let FROM_COPY = false
export async function openCopy(): Promise<unknown> {
  const copy = await fetchJson<{ capture_id: string; catalog: unknown }>('/last-good.json')
  setCapture(copy.capture_id); FROM_COPY = true
  return copy.catalog
}
export const explorerUrl = (path: string) => `/v1/explorer${path}${path.includes('?') ? '&' : '?'}capture=${CAPTURE_ID}`
/** A server that has not answered after 15 seconds counts as away. */
export async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort('late'), 15_000)
  signal?.addEventListener('abort', () => stop.abort(signal.reason))
  try {
    const response = await fetch(path, { signal: stop.signal })
    if (response.ok) return await response.json()
    const problem = await response.json().catch(() => null)
    throw Object.assign(new Error(problem?.detail ?? 'The server did not answer.'), { status: response.status })
  } catch (error) {
    if ((error as { status?: number }).status || signal?.aborted) throw error
    throw new Error(stop.signal.reason === 'late' ? 'The server took too long to answer.' : 'The server could not be reached.')
  } finally { clearTimeout(timer) }
}
/** True when the server was away, false when it answered that there is no such thing. */
export const away = (error: string | null) => !!error?.startsWith('The server ')
/** Reads until it works: after a failure again in 5, 10, 20 and 40 seconds, then once a minute, and at once when the reader asks (`aan:again`). A 4xx is an answer, so it is not asked again, but a 429 only means too fast. `read` has to reject when it fails. */
export function keepReading(read: () => Promise<unknown>) {
  let tries = 0, failed = false, shut = false, later: ReturnType<typeof setTimeout> | undefined
  const now = () => { clearTimeout(later); return read().then(() => { tries = 0; failed = false }, (error: { status?: number }) => {
    failed = !(error.status && error.status < 500 && error.status !== 429)
    if (failed && !shut) later = setTimeout(next, Math.min(5000 * 2 ** tries++, 60_000))
  }) }
  const next = () => { if (document.hidden) later = setTimeout(next, 60_000); else void now() }, ask = () => { if (failed) { tries = 0; void now() } }
  addEventListener('aan:again', ask); addEventListener('online', ask)
  void now()
  return { now, stop: () => { shut = true; clearTimeout(later); removeEventListener('aan:again', ask); removeEventListener('online', ask) } }
}
export function useJson<T>(url: string | null) {
  const [state, setState] = useState<{url:string|null;data:T|null;error:string|null;loading:boolean}>({url:null,data:null,error:null,loading:!!url})
  useEffect(() => {
    const controller = new AbortController()
    if (!url) { setState({url,data:null,error:null,loading:false}); return }
    setState({url,data:null,error:null,loading:true})
    const reading = keepReading(() => fetchJson<T>(url,controller.signal).then(data=>setState({url,data,error:null,loading:false}), error=>{if (!controller.signal.aborted) setState({url,data:null,error:String(error.message),loading:false}); throw error}))
    return () => { reading.stop(); controller.abort() }
  }, [url])
  return state.url === url ? state : {data:null,error:null,loading:!!url}
}
export function useExplorer<T>(path: string|null) { return useJson<T>(path ? explorerUrl(path) : null) }
export type ExplorerRecord = {capture_id?:string;id:string;kind:'interaction'|'chat'|'announcement'|'review';ts:number;block:number|null;actor:string;recipient:string;raw:Record<string,unknown>}
export type RecordPage = {capture_id:string;items:ExplorerRecord[];total:number;next_cursor:string|null}
