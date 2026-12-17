import { useState } from "react"
import { Copy } from "@phosphor-icons/react"

export function EmbedBadge({ id, name }: { id: string; name: string }) {
  const [state, setState] = useState("")
  const snippet = `![AAN-TV](${location.origin}/v1/explorer/badges/program/${id}.svg)`
  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet)
      setState("Copied")
      setTimeout(() => setState(""), 2000)
    } catch { setState("Select the Markdown below") }
  }
  return <span className="inline-grid min-w-0 gap-1 text-left font-mono text-xs">
    <button type="button" onClick={copy} aria-label={`Embed README Badge for ${name}`} className="inline-flex min-h-8 items-center gap-1 hover:underline">
      <Copy weight="light" size={16} />Embed README Badge
    </button>
    <span role="status">{state}</span>
    {state.startsWith("Select") && <input aria-label="Badge Markdown" className="w-full" readOnly onFocus={e => e.target.select()} value={snippet} />}
  </span>
}
