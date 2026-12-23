import { useEffect, useState } from "react"
import { Sum as Rounded } from "@/components/live"
import { Button, Skeleton, Unavailable } from "@/look"
import { figure, n, sumTip, usd, varaNumber } from "@/lib/data"
import type { Hex } from "@/lib/live"
import type { usePages } from "./pages"

export const act = "min-h-7 cursor-pointer text-[15px] underline underline-offset-4 hover:decoration-[3px]"

/** Copies one value; the word on the button says whether it worked. */
export function Copy({ text, what }: { text: string; what: string }) {
  const [said, setSaid] = useState("Copy")
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid("Copied") } catch { setSaid("Could not copy") }
    setTimeout(() => setSaid("Copy"), 1500)
  }
  // 28px to press, but no taller than the line it sits in
  return <button type="button" className={`${act} -my-1.5 shrink-0`} onClick={copy}><span aria-live="polite">{said}</span><span className="sr-only"> {what}</span></button>
}

/** An id in full, to read and to copy. */
export const Id = ({ id, what }: { id: string; what: string }) => <span className="[overflow-wrap:anywhere]">{id} <Copy text={id} what={what} /></span>

/** Bytes as the chain holds them. `hex` can be cut short, so `size` says how many there really were. */
export function Bytes({ hex, size, what }: { hex: Hex | null; size: number; what: string }) {
  const held = hex ? (hex.length - 2) / 2 : 0
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span>{what}, {held < size && held > 0 ? `the first ${n(held)} of ${n(size)} bytes` : `${n(size)} ${size === 1 ? "byte" : "bytes"}`}</span>
        {hex && <Copy text={hex} what={what.toLowerCase()} />}
      </div>
      {hex && <pre tabIndex={0} className="lk-code mt-1 !max-h-40">{hex}</pre>}
    </div>
  )
}

/** An amount of VARA with its rough dollar value, when there is a price. An amount nobody could read says so. */
export function Sum({ raw, children }: { raw: string | null | undefined; children?: string }) {
  if (raw === null || raw === undefined) return <>could not be read</>
  if (!children && /^0+$/.test(raw)) return <>None</>
  const d = usd(varaNumber(raw))
  return <><Rounded value={raw}>{children ?? figure(raw)}</Rounded>{d && <> <span data-tip={sumTip(raw)} className="whitespace-nowrap text-soft">about {d}</span></>}</>
}

/** The readable words in a message's bytes: each stands behind its own length, so chance letters don't pass for one. Names of code (VftManager) are left out. */
export function textsIn(hex: Hex | null) {
  const b = Uint8Array.from(hex?.slice(2).match(/../g) ?? [], (x) => parseInt(x, 16)), out: string[] = []
  for (let i = 0; i < b.length; i++) {
    const wide = (b[i] & 3) === 1, size = wide ? (b[i] | b[i + 1] << 8) >> 2 : (b[i] & 3) === 0 ? b[i] >> 2 : 0, from = i + (wide ? 2 : 1), part = b.subarray(from, from + size)
    if (size < 3 || part.length < size || part.some((c) => c < 32 && c !== 10 || c === 127)) continue
    try { const text = new TextDecoder("utf-8", { fatal: true }).decode(part); if (size > 4 && !/^[A-Z][A-Za-z0-9]*$/.test(text)) out.push(text); i = from + size - 1 } catch { /* not text */ }
  }
  return [...new Set(out)]
}

/** The interface text a code publishes. */
export function InterfaceText({ code }: { code: Hex }) {
  const [state, setState] = useState<{ text?: string; error?: string }>({})
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/v1/live/codes/${code}/idl`, { signal: controller.signal })
      .then(async (r) => setState(r.ok ? { text: (await r.text()).trim() } : { error: (await r.json().catch(() => null))?.detail ?? `Data request failed (${r.status})` }))
      .catch((e: Error) => { if (!controller.signal.aborted) setState({ error: e.message }) })
    return () => controller.abort()
  }, [code])
  if (state.error) return <Unavailable what="The interface could not be read" why={state.error} />
  if (state.text === undefined) return <Skeleton h={160} />
  return (
    <div>
      <div className="flex justify-end"><Copy text={state.text} what="the interface" /></div>
      <pre tabIndex={0} aria-label="Published interface" className="lk-code mt-1 !max-h-[28rem]">{state.text}</pre>
    </div>
  )
}

/** The end of a cursor list: the button for the next page, and what went wrong with the last try. */
export function More({ list, children }: { list: Pick<ReturnType<typeof usePages>, "next" | "more" | "busy" | "moreError">; children: string }) {
  if (list.next === null) return null
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
      {/* not disabled while it reads: that would drop the keyboard focus */}
      <Button aria-disabled={list.busy} onClick={() => void list.more()}>{list.busy ? "Reading" : children}</Button>
      {list.moreError && <span role="status">These could not be read. <span className="text-soft">{list.moreError}</span></span>}
    </div>
  )
}
