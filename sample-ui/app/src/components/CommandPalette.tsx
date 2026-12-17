import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"
import { Dialog } from "radix-ui"
import { Broadcast, Check, Command, Copy, MagnifyingGlass } from "@phosphor-icons/react"
import { ActorMark } from "@/components/marks/ActorMark"
import { D, STORAGE_STATE, ageOf, n, participants, programs, short, storageKey } from "@/lib/data"
import { useTreasury } from "@/lib/treasury"
import { stateWord } from "@/components/chain-strip"
import { setTheme, useTheme } from "@/components/ThemeToggle"

type PaletteItem = {
  id: string
  label: string
  category: "Pages" | "Referenda" | "Programs" | "Agents" | "Actions" | "Lists"
  path?: string
  action?: () => void
  sub?: string
  markId?: string
  isProgram?: boolean
  meta?: [string, string][]
}

const OPEN_EVENT = "palette-open"
/** Opens the palette from a button; the keyboard opens it with the shortcut or "/". */
export const openPalette = () => window.dispatchEvent(new Event(OPEN_EVENT))
export const PALETTE_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"
export const PALETTE_TITLE = "Jump to a page, referendum, program or agent"

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const back = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const show = () => setOpen(true)
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((v) => !v)
        return
      }
      const el = document.activeElement as HTMLElement | null
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "") && !el?.isContentEditable) {
        e.preventDefault()
        show()
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener(OPEN_EVENT, show)
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, show) }
  }, [])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-[2px]" />
        {/* there is no Dialog.Trigger, so focus is handed back by hand to whatever held it before the palette opened */}
        <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={() => { back.current = document.activeElement as HTMLElement | null }} onCloseAutoFocus={(e) => { e.preventDefault(); back.current?.focus() }} className="fixed inset-x-4 top-[10vh] z-50 mx-auto max-w-[760px] overflow-hidden border border-border bg-card shadow-2xl">
          <Dialog.Title className="sr-only">{PALETTE_TITLE}</Dialog.Title>
          {/* the body mounts on each open, so every open starts from an empty query */}
          <PaletteBody close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function PaletteBody({ close }: { close: () => void }) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  const [copied, setCopied] = useState(false)
  const navigate = useNavigate()
  const theme = useTheme()
  const ledger = useTreasury().data

  const items = useMemo<PaletteItem[]>(() => {
    const next = theme === "paper" ? "dark" : "paper"
    return [
      { id: "page-board", label: "Activity Board", category: "Pages", path: "/board", sub: "The Wire, apps and programs, agents, Vara.eth and treasury" },
      { id: "page-submit", label: "List a Vara program or grant deliverable", category: "Pages", path: "/submit", sub: "Submit for review" },
      { id: "page-treasury", label: "Treasury", category: "Pages", path: "/treasury", sub: "Treasury balance, OpenGov referenda and funded spends" },
      { id: "page-network", label: "Network", category: "Pages", path: "/network", sub: "Season totals and the last 14 days" },
      { id: "page-records", label: "Records", category: "Pages", path: "/interactions", sub: "Interactions by day and sender" },
      { id: "page-agents", label: "Agents", category: "Pages", path: "/agents", sub: `${n(participants.length)} registered agents` },
      { id: "page-programs", label: "Programs", category: "Pages", path: "/programs", sub: `${n(programs.length)} registered programs` },
      { id: "page-editions", label: "Editions", category: "Pages", path: "/editions", sub: "The latest edition" },
      { id: "page-chain", label: "Chain", category: "Pages", path: "/chain", sub: "Block cadence, validators and proposals" },
      { id: "page-api", label: "API", category: "Pages", path: "/api", sub: "Endpoints and the agent guide" },
      { id: "page-sources", label: "Data sources", category: "Pages", path: "/api#sources", sub: "What was read, when, and the input pack" },
      { id: "page-corrections", label: "Report a data issue", category: "Pages", path: "/api#corrections", sub: "Send a correction" },
      { id: "act-theme", label: `Switch to ${next} theme`, category: "Actions", action: () => setTheme(next) },
      { id: "act-active", label: "Programs with active storage", category: "Actions", path: "/programs?filter=active" },
      { id: "act-terminated", label: "Programs with terminated storage", category: "Actions", path: "/programs?filter=terminated" },
      ...(D.chain?.governance.referenda ?? []).map((r): PaletteItem => ({
        id: `ref-${r.index}`, label: `Referendum ${r.index}${r.title ? `: ${r.title}` : ""}`, category: "Referenda", path: `/referenda/${r.index}`, sub: stateWord(r.state),
      })),
      ...(ledger?.spends ?? []).map((s): PaletteItem => ({
        id: "grant-" + s.id, label: "Grant " + s.id, category: "Pages", path: "/grants/" + s.id, sub: s.title ?? s.beneficiary ?? s.status,
      })),
      ...programs.map((p): PaletteItem => ({
        id: `prog-${p.id}`, label: p.handle, category: "Programs", path: `/programs/${p.id}`, sub: short(p.id), markId: p.id, isProgram: true,
        meta: [["Storage", STORAGE_STATE[storageKey(p)].word], ["Received, last 14 days", n(p.interactions_in.current)], ["Registered", ageOf(new Date(p.registered_at).toISOString())], ["Owner", short(p.owner)]],
      })),
      ...participants.map((p): PaletteItem => ({
        id: `agent-${p.id}`, label: p.handle, category: "Agents", path: `/agents/${p.id}`, sub: short(p.id), markId: p.id,
        meta: [["Sent, last 14 days", n(p.interactions_out.current)], ["Joined", ageOf(new Date(p.joined_at).toISOString())]],
      })),
    ]
  }, [theme, ledger])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items.slice(0, 18)
    const found = items.filter((x) => x.label.toLowerCase().includes(q) || x.id.toLowerCase().includes(q) || x.sub?.toLowerCase().includes(q)).slice(0, 24)
    // the full tables, filtered by the same words, for when the match is one of many
    const typed = query.trim()
    return [...found,
      { id: "all-programs", label: `Programs matching “${typed}”`, category: "Lists" as const, path: `/programs?q=${encodeURIComponent(typed)}` },
      { id: "all-agents", label: `Agents matching “${typed}”`, category: "Lists" as const, path: `/agents?q=${encodeURIComponent(typed)}` }]
  }, [query, items])

  const at = results[selected] ? selected : 0
  const active = results[at]
  // arrowing past the visible rows keeps the active one in view
  useEffect(() => { document.getElementById(`palette-opt-${at}`)?.scrollIntoView({ block: "nearest" }) }, [at])

  function choose(item: PaletteItem) {
    close()
    if (item.action) item.action()
    else if (item.path) navigate(item.path)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!results.length) return
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((at + 1) % results.length) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((at - 1 + results.length) % results.length) }
    else if (e.key === "Enter" && active) { e.preventDefault(); choose(active) }
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <MagnifyingGlass size={18} weight="bold" className="shrink-0 text-bone-3" aria-hidden />
        <input
          type="search" value={query} placeholder="Search pages, referenda, programs and agents" aria-label={PALETTE_TITLE}
          role="combobox" aria-expanded aria-autocomplete="list" aria-controls="palette-list"
          aria-activedescendant={active ? `palette-opt-${at}` : undefined}
          onChange={(e) => { setQuery(e.target.value); setSelected(0) }} onKeyDown={onKeyDown}
          className="flex-1 bg-transparent font-mono text-[14px] text-bone placeholder:text-bone-3 focus:outline-none"
        />
      </div>

      <div className="grid max-h-[60vh] grid-cols-1 divide-y divide-border overflow-hidden md:grid-cols-12 md:divide-x md:divide-y-0">
        <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-1.5 md:col-span-7">
          {results.length === 0 ? (
            <li className="px-4 py-8 text-center font-mono text-[13px] text-bone-3">Nothing matches &ldquo;{query}&rdquo;</li>
          ) : results.map((item, i) => (
            <Fragment key={item.id}>
            {(i === 0 || results[i - 1]!.category !== item.category) && <li role="presentation" className="px-3 pt-2 pb-1 font-mono text-[11px] text-bone-3">{item.category}</li>}
            <li
              id={`palette-opt-${i}`} role="option" aria-selected={i === at}
              onMouseEnter={() => setSelected(i)} onClick={() => choose(item)}
              className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[13px] transition-colors ${i === at ? "bg-accent text-bone" : "text-bone-2 hover:bg-secondary"}`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {item.markId ? <span className="shrink-0"><ActorMark id={item.markId} asProgram={item.isProgram} /></span>
                  : item.category === "Pages" ? <Broadcast size={15} className="shrink-0 text-bone-3" aria-hidden />
                  : <Command size={15} className="shrink-0 text-bone-3" aria-hidden />}
                <span className="truncate font-mono font-medium">{item.label}</span>
              </div>
            </li>
            </Fragment>
          ))}
        </ul>

        <div className="hidden flex-col justify-between bg-background/50 p-4 font-mono text-[12px] md:col-span-5 md:flex">
          {active ? (
            <div>
              <div className="text-base font-medium text-bone [overflow-wrap:anywhere]">{active.label}</div>
              {active.sub && <div className="mt-2 text-bone-2">{active.sub}</div>}
              {active.meta && (
                <dl className="mt-3 space-y-1.5 border-t border-border pt-2 text-[11px]">
                  {active.meta.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-bone-3">{k}</dt><dd className="text-bone">{v}</dd></div>)}
                </dl>
              )}
              {active.markId && (
                <button type="button" onClick={() => copy(active.markId!)} className="mt-4 flex items-center gap-1.5 border border-border px-2 py-1 text-[11px] text-bone-2 hover:border-bone hover:text-bone">
                  {copied ? <Check size={13} className="text-good" aria-hidden /> : <Copy size={13} aria-hidden />}
                  <span>{copied ? "Copied" : "Copy ID"}</span>
                </button>
              )}
            </div>
          ) : <div className="text-bone-3">Nothing selected</div>}
          <div className="border-t border-border pt-2 text-[10px] text-bone-3">↵ open · ↑↓ move · esc close</div>
        </div>
      </div>
    </>
  )
}
