import { StrictMode, useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import { initializeData, setPrice } from './lib/data'
import { CAPTURE_ID, fetchJson, setCapture } from './lib/api'
import { BootSkeleton } from './components/skeleton'

function Bootstrap() {
  const [App, setApp] = useState<ComponentType|null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function start() {
      const pinned = new URLSearchParams(location.search).get('capture')
      if (pinned) setCapture(pinned, true) // a shared link names its capture; the id is validated before it reaches a URL
      else setCapture((await fetchJson<{capture_id:string}>('/v1/explorer/current')).capture_id)
      const price = fetchJson<{ usd: number; read_at: string; source: string; stale: boolean }>('/v1/explorer/price').catch(() => null)
      const data = await fetchJson<unknown>(`/v1/explorer/catalog?capture=${CAPTURE_ID}`)
      setPrice(await price)
      if (!active) return
      initializeData(data)
      const app = await import('./App')
      if (active) setApp(() => app.default)
    }
    start().catch(e => {if(active) setError(e.message)})
    return () => {active=false}
  }, [])
  if (App) return <BrowserRouter><App /></BrowserRouter>
  if (!error) return <BootSkeleton />
  return <main className="mx-auto max-w-xl p-8"><h1 className="text-3xl">AAN-TV</h1><p className="mt-4" role="alert">{error}</p>{location.search.includes('capture=') ? <a className="mt-4 block underline" href={location.pathname}>View the latest capture instead</a> : <button className="mt-4 underline" onClick={()=>location.reload()}>Retry data connection</button>}</main>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Bootstrap /></StrictMode>)
