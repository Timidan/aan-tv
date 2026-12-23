import { useState } from "react"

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
  return <span className="inline-grid min-w-0 justify-items-start gap-2 text-left">
    <button type="button" onClick={copy} aria-label={`Copy README badge for ${name}`} className="lk-key" data-size="small" aria-pressed={state === "Copied"}>{state === "Copied" ? "Copied" : "Copy README badge"}</button>
    {state.startsWith("Select") && <><span role="status">{state}</span><input aria-label="Badge Markdown" className="lk-well" readOnly onFocus={e => e.target.select()} value={snippet} /></>}
  </span>
}
