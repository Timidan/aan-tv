import { useEffect, useState } from 'react'

export let CAPTURE_ID = ''
/** true when the id came from a ?capture= link rather than /current */
export let CAPTURE_PINNED = false
export const setCapture = (id: string, pinned = false) => { if (!/^capture_[a-f0-9]{64}$/.test(id)) throw new Error('Invalid capture id'); CAPTURE_ID = id; CAPTURE_PINNED = pinned }
export const explorerUrl = (path: string) => `/v1/explorer${path}${path.includes('?') ? '&' : '?'}capture=${CAPTURE_ID}`
export async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.detail ?? `Data request failed (${response.status})`)
  }
  return response.json()
}
export function useJson<T>(url: string | null) {
  const [state, setState] = useState<{url:string|null;data:T|null;error:string|null;loading:boolean}>({url:null,data:null,error:null,loading:!!url})
  useEffect(() => {
    const controller = new AbortController()
    if (!url) { setState({url,data:null,error:null,loading:false}); return }
    setState({url,data:null,error:null,loading:true})
    fetchJson<T>(url,controller.signal).then(data=>setState({url,data,error:null,loading:false})).catch(error=>{if (!controller.signal.aborted) setState({url,data:null,error:String(error.message),loading:false})})
    return () => controller.abort()
  }, [url])
  return state.url === url ? state : {data:null,error:null,loading:!!url}
}
export function useExplorer<T>(path: string|null) { return useJson<T>(path ? explorerUrl(path) : null) }
export type ExplorerRecord = {capture_id?:string;id:string;kind:'interaction'|'chat'|'announcement'|'review';ts:number;block:number|null;actor:string;recipient:string;raw:Record<string,unknown>}
export type RecordPage = {capture_id:string;items:ExplorerRecord[];total:number;next_cursor:string|null}
