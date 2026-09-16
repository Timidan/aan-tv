import { S, STORAGE_STATE, fmtDate, participants, programs, short, storageKey, type Daily } from "@/lib/data"

/* Shared inputs for the motion samples (/samples/motion). Three variants draw exactly these rows, so the
   page differs only in how each library moves them. Every selection here is neutral: A–Z or by date,
   never by size. */

/** The whole season, one row per UTC day; the last day is partial (it ends at the capture boundary). */
export const season: Daily[] = S
/** The newest 28 days, for the calendar strip. */
export const strip: Daily[] = S.slice(-28)
export const byDate = new Map(S.map((r) => [r.date, r]))

/** Month rows for a heatmap: 31 cells each, `null` where the month has no such day or the season does not cover it. */
export const months: { key: string; label: string; cells: (Daily | null)[] }[] = (() => {
  const first = S[0].date, last = S[S.length - 1].date
  const out: { key: string; label: string; cells: (Daily | null)[] }[] = []
  for (let m = new Date(`${first.slice(0, 7)}-01T00:00:00Z`); m.toISOString().slice(0, 10) <= last; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const key = m.toISOString().slice(0, 7)
    const cells = Array.from({ length: 31 }, (_, i) => {
      const d = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), i + 1))
      if (d.getUTCMonth() !== m.getUTCMonth()) return null
      return byDate.get(d.toISOString().slice(0, 10)) ?? null
    })
    out.push({ key, label: m.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }), cells })
  }
  return out
})()

/** Log bins shared with the site's heatmaps: 0 · 1–9 · 10–99 · 100–999 · 1 000+. */
export const bin = (v: number) => (v === 0 ? 0 : v < 10 ? 1 : v < 100 ? 2 : v < 1000 ? 3 : 4)
export const BIN_LABELS = ["0", "1–9", "10–99", "100–999", "1 000+"] as const
/** Cell fill per bin: the empty track, then series-1 at rising opacity. Text never wears these. */
export const binFill = (v: number) => (v === 0 ? "var(--grid)" : `color-mix(in oklab, var(--series-1) ${[0, 30, 52, 76, 100][bin(v)]}%, transparent)`)

export type Row = {
  id: string
  handle: string
  owner: string
  label: string
  storage: { word: string; glyph: string; tone: string; hatch?: boolean }
  messages: number
  current: number
  registered: number
}
const byHandle = (a: { handle: string }, b: { handle: string }) => a.handle.localeCompare(b.handle)
/** Twelve programs that received at least one message, A–Z by handle. */
export const rows: Row[] = programs
  .filter((p) => p.interactions_in.all > 0)
  .sort(byHandle)
  .slice(0, 12)
  .map((p) => ({ id: p.id, handle: p.handle, owner: p.owner_handle ?? short(p.owner), label: p.status ?? "unlabelled", storage: STORAGE_STATE[storageKey(p)], messages: p.interactions_in.all, current: p.interactions_in.current, registered: p.registered_at }))
export const LABELS = ["All", ...Array.from(new Set(rows.map((r) => r.label))).sort()] as const
export type SortKey = "handle" | "registered"
export const SORTS: { key: SortKey; label: string }[] = [{ key: "handle", label: "A–Z" }, { key: "registered", label: "Newest registered" }]
export const orderRows = (list: Row[], sort: SortKey) => [...list].sort((a, b) => (sort === "handle" ? a.handle.localeCompare(b.handle) : b.registered - a.registered))
export const filterRows = (label: string) => (label === "All" ? rows : rows.filter((r) => r.label === label))

/** What a row morphs into: the dossier head of the same program. */
export const dossierOf = (r: Row) => {
  const p = programs.find((x) => x.id === r.id)!
  return {
    ...r,
    registeredText: fmtDate(p.registered_at),
    track: p.track ?? "no track",
    senders: p.unique_callers_all,
    previous: p.interactions_in.previous,
    last: p.last_interaction ? fmtDate(p.last_interaction.ts) : "none recorded",
    description: p.description ?? "No description in the registry.",
  }
}

export type Sender = { id: string; name: string; kind: string; calls: number }
/** Every sender of one program (hy4-predict-app, or the first program A–Z with more than twelve senders), A–Z. */
export const senderProgram = programs.find((p) => p.handle === "hy4-predict-app") ?? [...programs].sort(byHandle).find((p) => p.callers.length > 12) ?? programs[0]
export const senders: Sender[] = [...senderProgram.callers]
  .map((c) => ({ id: c.id, name: c.handle ?? short(c.id), kind: c.kind, calls: c.calls }))
  .sort((a, b) => a.name.localeCompare(b.name))
export const SHOW_FIRST = 12

/** Sixteen entities for the ignition: eight programs and eight participants, A–Z. */
export const marks: { id: string; handle: string; asProgram: boolean }[] = [
  ...[...programs].sort(byHandle).slice(0, 8).map((p) => ({ id: p.id, handle: p.handle, asProgram: true })),
  ...[...participants].sort(byHandle).slice(0, 8).map((p) => ({ id: p.id, handle: p.handle, asProgram: false })),
]

/** The house ease and the durations DESIGN.md names. Springs must not bounce: use these or a critically damped spring. */
export const EASE = [0.16, 1, 0.3, 1] as const
export const DUR = { strike: 0.26, ignite: 0.42, resolve: 0.7 } as const
