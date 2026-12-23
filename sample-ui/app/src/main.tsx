import { StrictMode, Suspense, startTransition, useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import { initializeData, setPrice } from './lib/data'
import { CAPTURE_ID, away, fetchJson, keepReading, openCopy, setCapture } from './lib/api'
import { BootFrame, BootSkeleton } from './components/skeleton'

function Bootstrap() {
  const [App, setApp] = useState<ComponentType|null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function start() {
      const pinned = new URLSearchParams(location.search).get('capture')
      const price = fetchJson<{ usd: number; read_at: string; source: string; stale: boolean }>('/v1/explorer/price', AbortSignal.timeout(4_000)).catch(() => null)
      const read = async () => {
        if (pinned) setCapture(pinned, true) // a shared link names its capture; the id is validated before it reaches a URL
        else setCapture((await fetchJson<{capture_id:string}>('/v1/explorer/current')).capture_id)
        return fetchJson<unknown>(`/v1/explorer/catalog?capture=${CAPTURE_ID}`)
      }
      // a link to one capture is never answered with another
      const data = await read().catch(e => { if (pinned || e.status < 500) throw e; return openCopy().catch(() => { throw e }) })
      setPrice(await price)
      if (!active) return
      initializeData(data)
      const app = await import('./App')
      // the placeholders stay until the page's own code is here too, and give way once
      if (active) startTransition(() => setApp(() => app.default))
    }
    // a server that was away is asked again by itself; the reader is told that it is our outage, not the network's
    const reading = keepReading(() => start().catch(e => { if (active) setError(away(e.message) ? `${e.message} This is our outage, and it says nothing about Vara. The page opens by itself once the server is back.` : e.message); throw e }))
    return () => {active=false; reading.stop()}
  }, [])
  if (App) return <BrowserRouter><App /></BrowserRouter>
  if (!error) return <BootSkeleton />
  return <BootFrame><main className="mt-8 max-w-[60ch]"><h1 className="text-[24px]">The data did not arrive</h1><p className="mt-2 text-[16px] leading-relaxed text-soft" role="alert">{error}</p>{location.search.includes('capture=') ? <a className="mt-4 block underline" href={location.pathname}>View the latest capture instead</a> : <button className="mt-4 underline" onClick={()=>location.reload()}>Try again</button>}</main></BootFrame>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Suspense fallback={<BootSkeleton />}><Bootstrap /></Suspense></StrictMode>)
