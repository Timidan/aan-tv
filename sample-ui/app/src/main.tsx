import { StrictMode, useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import { initializeData, setPrice } from './lib/data'
import { CAPTURE_ID, fetchJson, setCapture } from './lib/api'
import { BootFrame, BootSkeleton } from './components/skeleton'

function Bootstrap() {
  const [App, setApp] = useState<ComponentType|null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    // the data service answers in well under a second; after 15 s the reader is told it is our outage, not the network's
    const budget = () => AbortSignal.timeout(15_000)
    async function start() {
      const pinned = new URLSearchParams(location.search).get('capture')
      if (pinned) setCapture(pinned, true) // a shared link names its capture; the id is validated before it reaches a URL
      else setCapture((await fetchJson<{capture_id:string}>('/v1/explorer/current', budget())).capture_id)
      const price = fetchJson<{ usd: number; read_at: string; source: string; stale: boolean }>('/v1/explorer/price', AbortSignal.timeout(4_000)).catch(() => null)
      const data = await fetchJson<unknown>(`/v1/explorer/catalog?capture=${CAPTURE_ID}`, budget())
      setPrice(await price)
      if (!active) return
      initializeData(data)
      const app = await import('./App')
      if (active) setApp(() => app.default)
    }
    start().catch(e => {if(active) setError(e.name === 'TimeoutError' ? "AAN-TV's data service did not answer within 15 seconds. This is our outage; it says nothing about the network." : e.message)})
    return () => {active=false}
  }, [])
  if (App) return <BrowserRouter><App /></BrowserRouter>
  if (!error) return <BootSkeleton />
  return <BootFrame><main className="mt-8 max-w-[60ch]"><h1 className="text-[20px] text-bone">The data did not arrive</h1><p className="mt-2 text-[15px] leading-relaxed text-bone-2" role="alert">{error}</p>{location.search.includes('capture=') ? <a className="mt-4 block underline" href={location.pathname}>View the latest capture instead</a> : <button className="mt-4 underline" onClick={()=>location.reload()}>Try again</button>}</main></BootFrame>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Bootstrap /></StrictMode>)
