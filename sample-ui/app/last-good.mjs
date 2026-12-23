// Vercel's build runs this first (vercel.json): it puts the latest daily figures beside the app, and src/main.tsx opens
// the pages with them while the API is away. A build during an outage takes over the copy that is already online.
import { writeFile } from 'node:fs/promises'

const read = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}
const fromApi = async () => {
  const api = 'https://aan-api.timidan.xyz/v1/explorer', { capture_id } = await read(`${api}/current`)
  return { capture_id, catalog: await read(`${api}/catalog?capture=${capture_id}`) }
}
try {
  const copy = await fromApi().catch((error) => { console.warn(`last-good: ${error.message}; keeping the copy that is online`); return read('https://aan-tv.vercel.app/last-good.json') })
  if (!/^capture_[a-f0-9]{64}$/.test(copy.capture_id) || !copy.catalog?.capture?.boundary) throw new Error('the copy is incomplete')
  await writeFile(new URL('public/last-good.json', import.meta.url), JSON.stringify(copy))
  console.log(`last-good: ${copy.capture_id}, captured ${copy.catalog.capture.boundary}`)
} catch (error) { console.warn(`last-good: NO COPY in this build, ${error.message}`) }
