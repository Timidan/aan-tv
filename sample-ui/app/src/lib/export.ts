// Download a table as CSV with its provenance in comment lines.
import { CAPTURE_ID } from "./api"
import { D } from "./data"

const save = (name: string, mime: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const cell = (v: string | number | null | undefined) => {
  if (v === null || v === undefined) return ""
  const raw = String(v)
  // Spreadsheet programs evaluate these prefixes as formulas when a CSV is opened.
  const s = /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Rows keyed by column name; `provenance` lines (window, units, exclusions, capture) lead as `# ` comments. */
export function downloadCsv(name: string, rows: Record<string, string | number | null>[], provenance: string[] = []) {
  const cols = rows.length ? Object.keys(rows[0]) : []
  // the lines every file needs to be cited: which capture, its exact boundary, where the rows came from, and terms
  const standard = [
    `capture: ${CAPTURE_ID}`,
    `capture boundary: ${D.capture.boundary}`,
    `source: ${D.sources.indexer.endpoint} and Vara RPC state at finalized block ${D.sources.chain.finalized_block}, read by AAN-TV`,
    "terms: CC BY 4.0 for this export; cite AAN-TV and the capture id; source rows remain the indexer's and the chain's",
  ]
  const lines = [
    ...[...standard, ...provenance].map((p) => `# ${p}`),
    cols.join(","),
    ...rows.map((r) => cols.map((c) => cell(r[c])).join(",")),
  ]
  save(name, "text/csv;charset=utf-8", lines.join("\n") + "\n")
}
