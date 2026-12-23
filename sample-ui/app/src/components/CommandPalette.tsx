import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"
import { Dialog } from "radix-ui"
import { MORE, NAV, OTHER } from "@/lib/board"
import { STORAGE_STATE, ageOf, interactionById, momentTip, n, participants, plural, programPath, programs, short, storageKey, vara } from "@/lib/data"
import { readLive, useLive, type LiveProgram, type Page, type Pools, type Tokens, type Validators } from "@/lib/live"
import { nameOfAccount, useVotes } from "@/pages/treasury/parts"
import { END } from "@/pages/treasury/say"
import { useTreasury } from "@/lib/treasury"
import { STATES } from "@/lib/plain"
import { headline } from "./vara"
import { Logo } from "./Logo"
import { setTheme, useTheme } from "@/components/ThemeToggle"

type PaletteItem = {
  id: string
  label: string
  category: "Go to" | "Validators" | "Staking pools" | "Tokens" | "Pages" | "Votes" | "Payments" | "Programs" | "Agents" | "Other programs" | "Actions" | "Lists"
  path?: string | (() => Promise<string | null>)
  action?: () => void
  sub?: string
  copyId?: string
  isProgram?: boolean
  logo?: string
  meta?: [string, string, string?][]
}

const OPEN_EVENT = "palette-open"
/** Opens the palette from a button; the keyboard opens it with the shortcut or "/". */
export const openPalette = () => window.dispatchEvent(new Event(OPEN_EVENT))
export const PALETTE_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"
export const PALETTE_TITLE = "Search by address, message id, block or name"

const PAGE_SUB: Record<string, string> = {
  "/network": "Who uses Vara, what they do and what waits",
  "/board": "Every message as it happens, newest first",
  "/programs": "Every program on Vara and who uses it",
  "/waiting": "What is still open, and who can act on it",
  "/agents": `The agent season: ${n(programs.length)} programs, ${n(participants.length)} people`,
  "/tokens": "What VARA costs, and every token on Vara",
  "/staking": "Find your validator, and see whom it pays",
  "/bridge": "Transfers to Ethereum, and those that somebody has to finish",
  "/treasury": "What it holds, what is asked of it, and every vote",
  "/chain": "Block times, network upgrades and Vara.eth",
  "/interactions": "The season's messages, chat and announcements",
  "/editions": "One page a day, kept as it was",
  "/submit": "Send in a program or the result of a grant",
  "/api": "Every address that answers, for builders",
  "/api#sources": "What was read, and when",
  "/api#corrections": "Say what is wrong",
}

/** A 32-byte id is a message or an address. The live index knows which; what it does not hold may still be in the capture. Null when nobody could say. */
async function pathOf(id: string) {
  const message = await readLive(`/messages/${id}`, AbortSignal.timeout(8000)).then(() => true, (e: { status?: number }) => (e.status === 404 ? false : null))
  return message ? `/message/${id}` : interactionById(`interaction:${id}`) ? `/interactions/${encodeURIComponent(`interaction:${id}`)}` : message === false ? `/address/${id}` : null
}

/** Where a pasted address, message id, or the number of a block or a transfer goes; nothing for a name. */
function goTo(typed: string): PaletteItem[] {
  const id = /^(?:interaction:)?(0x[0-9a-f]{64})$/i.exec(typed)?.[1]?.toLowerCase()
  if (id) return [{ id: "go", category: "Go to", label: short(id), sub: id, path: () => pathOf(id) }]
  if (/^kG[1-9A-HJ-NP-Za-km-z]{47}$/.test(typed)) return [{ id: "go", category: "Go to", label: `Address ${short(typed)}`, sub: typed, path: `/address/${typed}` }]
  const [, kind = "", digits = ""] = /^(block|transfer)?\s*#?(\d[\d\s,.]*)$/i.exec(typed) ?? [], number = digits ? Number(digits.replace(/\D/g, "")) : NaN
  if (!Number.isSafeInteger(number)) return []
  return [
    ...(/^transfer/i.test(kind) ? [] : [{ id: "go", category: "Go to" as const, label: `Block ${n(number)}`, sub: "What happened in this block", path: `/chain?block=${number}` }]),
    // ponytail: the bridge counts its transfers from 0 and has made about a thousand; the page says so when there is no such one
    ...(/^block/i.test(kind) || number > 99_999 ? [] : [{ id: "transfer", category: "Go to" as const, label: `Transfer ${number} to Ethereum`, sub: "Where it is, and whether somebody has to finish it", path: `/bridge/${number}` }]),
  ]
}

/** How many of one kind stand in the list; a row at its end opens them all. */
const FEW = 5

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
        <Dialog.Overlay className="lk-veil" />
        {/* there is no Dialog.Trigger, so focus is handed back by hand to whatever held it before the palette opened */}
        <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={() => { back.current = document.activeElement as HTMLElement | null }} onCloseAutoFocus={(e) => { e.preventDefault(); (back.current?.isConnected ? back.current : document.getElementById("main"))?.focus({ preventScroll: true }) }} className="lk-palette">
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
  const [looking, setLooking] = useState(false), [failed, setFailed] = useState(false)
  const closed = useRef(false)
  useEffect(() => { closed.current = false; return () => { closed.current = true } }, [])
  const navigate = useNavigate()
  const theme = useTheme()
  const ledger = useTreasury().data, { votes } = useVotes(ledger?.referenda), validators = useLive<Validators>("/validators").data, pools = useLive<Pools>("/pools").data, tokens = useLive<Tokens>("/tokens").data

  const items = useMemo<PaletteItem[]>(() => {
    const next = theme === "dark" ? "light" : "dark"
    return [
      ...[...NAV, ...MORE, ...OTHER].map(([to, label]): PaletteItem => ({ id: `page-${to}`, label, category: "Pages", path: to, sub: PAGE_SUB[to] })),
      { id: "act-theme", label: `Switch to ${next} theme`, category: "Actions", action: () => setTheme(next) },
      { id: "act-active", label: "Season programs still running", category: "Actions", path: "/agents?of=programs&filter=active#list" },
      { id: "act-terminated", label: "Season programs that ended", category: "Actions", path: "/agents?of=programs&filter=terminated#list" },
      ...votes.map((v): PaletteItem => { const does = v.title ?? v.what; return {
        id: `ref-${v.index}`, label: `Vote ${v.index}${does ? `: ${does}` : ""}`, category: "Votes", path: `/referenda/${v.index}`, sub: v.end ? END[v.end] : v.stage ? "Open" : undefined,
      } }),
      // one that is still being decided is a vote, and stands above
      ...(ledger?.spends ?? []).filter((s) => s.status !== "deciding").map((s): PaletteItem => ({
        id: "grant-" + s.id, label: s.title ?? (s.amount_raw ? `${vara(s.amount_raw)} VARA to ${nameOfAccount(s.beneficiary)}` : s.id), category: "Payments", path: "/grants/" + s.id, sub: s.id.replace("ref-", "Vote ").replace("spend-", "Payment ").replace("proposal-", "Proposal "),
      })),
      ...(validators?.items ?? []).filter((v) => v.name).map((v): PaletteItem => ({ id: `validator-${v.id}`, label: v.name!, category: "Validators", path: `/address/${v.id}`, sub: short(v.id), copyId: v.id })),
      ...(tokens?.items ?? []).filter((t) => t.symbol ?? t.name).map((t): PaletteItem => ({ id: `token-${t.id}`, label: t.symbol ?? t.name!, category: "Tokens", logo: t.bridged ? t.symbol ?? undefined : undefined, path: `/programs/${t.id}`, sub: t.symbol && t.name ? t.name : short(t.id), copyId: t.id })),
      ...(pools?.items ?? []).map((p): PaletteItem => ({ id: `pool-${p.id}`, label: p.name ?? `Pool ${p.id}`, category: "Staking pools", path: `/address/${p.account}`, sub: p.name ? `Pool ${p.id}` : undefined, copyId: p.account })),
      ...programs.map((p): PaletteItem => ({
        id: `prog-${p.id}`, label: p.handle, category: "Programs", path: `/programs/${p.id}`, sub: short(p.id), copyId: p.id, isProgram: true,
        meta: [["On the chain", STORAGE_STATE[storageKey(p)].word], ["Received, last 14 days", n(p.interactions_in.current)], ["Registered", ageOf(p.registered_at), momentTip(p.registered_at)], ["Owner", short(p.owner), p.owner]],
      })),
      ...participants.map((p): PaletteItem => ({
        id: `agent-${p.id}`, label: p.handle, category: "Agents", path: `/agents/${p.id}`, sub: short(p.id), copyId: p.id,
        meta: [["Sent, last 14 days", n(p.interactions_out.current)], ["Joined", ageOf(p.joined_at), momentTip(p.joined_at)]],
      })),
    ]
  }, [theme, ledger, votes, validators, pools, tokens])

  // names of programs off the register, asked for once the typing stops
  const [asked, setAsked] = useState("")
  useEffect(() => { const timer = setTimeout(() => setAsked(query.trim()), 250); return () => clearTimeout(timer) }, [query])
  const others = useLive<Page<LiveProgram>>(asked.length > 1 ? `/programs?limit=8&q=${encodeURIComponent(asked)}` : null), live = others.data, waits = asked !== query.trim() || others.loading

  const results = useMemo(() => {
    const typed = query.trim(), q = typed.toLowerCase()
    if (!q) return items.filter((x) => x.category === "Pages" || x.category === "Actions")
    const go = goTo(typed)
    // a bare number is a vote's own number before it is a block
    const numbered = go.length && items.find((x) => x.id === `ref-${q.replace("#", "")}`)
    // a name that is exactly this comes before everything. Within a kind the names that start with it come first, then those that hold it, then the rest
    const kinds = [...new Set(items.map((x) => x.category))], far = (x: PaletteItem) => { const at = x.label.toLowerCase().indexOf(q); return at < 0 ? 2 : at && 1 }, same = (x: PaletteItem) => Number(x.label.toLowerCase() === q)
    const fits = items.filter((x) => x !== numbered && [x.label, x.sub, x.copyId].some((t) => t?.toLowerCase().includes(q)))
      .sort((a, b) => same(b) - same(a) || kinds.indexOf(a.category) - kinds.indexOf(b.category) || far(a) - far(b))
    // a few of each kind, so that many votes never push the programs and the agents out of sight
    const seen: Record<string, number> = {}, few = fits.filter((x) => (seen[x.category] = (seen[x.category] ?? 0) + 1) <= FEW)
    const whole = (kind: string, path: string): PaletteItem[] => (seen[kind]! > FEW ? [{ id: `all-${kind}`, label: `${kind} matching “${typed}”`, category: "Lists", path: path + encodeURIComponent(typed) }] : [])
    const more = (live?.items ?? []).filter((p) => p.label?.toLowerCase().includes(q) && !programPath(p.id) && !fits.some((x) => x.copyId === p.id))
    return [...(numbered ? [numbered] : []), ...go, ...few,
      ...more.map((p): PaletteItem => ({ id: `live-${p.id}`, label: p.label!, category: "Other programs", path: `/address/${p.id}`, sub: short(p.id), copyId: p.id, isProgram: true })),
      // the full tables, filtered by the same words, for when the match is one of many
      ...(more.length || fits.some((x) => x.isProgram) ? [{ id: "all-programs", label: `Programs matching “${typed}”`, category: "Lists" as const, path: `/programs?show=all&find=${encodeURIComponent(typed)}` }] : []),
      ...(fits.some((x) => x.category === "Agents") ? [{ id: "all-agents", label: `Agents matching “${typed}”`, category: "Lists" as const, path: `/agents?q=${encodeURIComponent(typed)}` }] : []),
      ...whole("Votes", "/treasury?find="), ...whole("Validators", "/staking?q="), ...whole("Staking pools", "/staking?of=pools&q=")]
  }, [query, items, live])

  const at = results[selected] ? selected : 0
  const active = results[at]
  const label = (item: PaletteItem) => item.category === "Payments" || item.category === "Votes" ? headline(item.label) : item.label
  const tip = (item: PaletteItem) => item.id === "go" ? item.sub : undefined
  // arrowing past the visible rows keeps the active one in view
  useEffect(() => { document.getElementById(`palette-opt-${at}`)?.scrollIntoView({ block: "nearest" }) }, [at])

  async function choose(item: PaletteItem) {
    if (looking) return
    let path = item.path
    if (typeof path === "function") {
      setLooking(true); setFailed(false)
      path = await path() ?? undefined
      if (closed.current) return
      setLooking(false)
      if (!path) { setFailed(true); return }
    }
    close()
    item.action?.()
    if (path) navigate(path)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!results.length) return
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((at + 1) % results.length) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((at - 1 + results.length) % results.length) }
    else if (e.key === "Enter" && active) { e.preventDefault(); choose(active) }
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})
  }

  return (
    <>
      <input
        type="search" value={query} readOnly={looking} placeholder="Address, message id, block or name" aria-label={PALETTE_TITLE}
        role="combobox" aria-expanded aria-autocomplete="list" aria-controls="palette-list"
        aria-activedescendant={active ? `palette-opt-${at}` : undefined}
        onChange={(e) => { setQuery(e.target.value); setSelected(0); setFailed(false) }} onKeyDown={onKeyDown}
        className="lk-well"
      />
      <p role="status" className="sr-only">{query.trim() && (results.length ? plural(results.length, "result") : waits ? "Looking" : `Nothing matches “${query}”`)}</p>
      <div className="lk-palette-body">
        <ul id="palette-list" role="listbox" aria-label="Results">
          {results.length === 0 ? (
            <li role="presentation" className="lk-palette-none">{waits ? "Looking" : <>Nothing matches &ldquo;{query}&rdquo;</>}</li>
          ) : results.map((item, i) => (
            <Fragment key={item.id}>
            {(i === 0 || results[i - 1]!.category !== item.category) && <li role="presentation">{item.category}</li>}
            <li id={`palette-opt-${i}`} role="option" aria-selected={i === at} onMouseMove={(e) => { if (e.movementX || e.movementY) setSelected(i) }} onClick={() => choose(item)}>
              {item.logo && <Logo of={item.logo} slot />}
              <span data-tip={tip(item)}>{looking && typeof item.path === "function" ? "Looking it up" : failed && typeof item.path === "function" ? "The server did not answer. Press Enter to try again." : label(item)}</span>
            </li>
            </Fragment>
          ))}
        </ul>
        <div className="lk-palette-about">
          {active && (
            <div>
              <b data-tip={tip(active)}>{label(active)}</b>
              {active.sub && <p data-tip={active.copyId && active.sub === short(active.copyId) ? active.copyId : active.category === "Votes" ? STATES[active.sub === "Open" ? "Voting" : active.sub] : undefined}>{active.sub}</p>}
              {active.meta && <dl>{active.meta.map(([k, v, hint]) => <div key={k}><dt>{k}</dt><dd data-tip={hint ?? STATES[v]}>{v}</dd></div>)}</dl>}
              {active.copyId && <button type="button" onClick={() => copy(active.copyId!)} className="lk-key" data-size="small" aria-pressed={copied}>{copied ? "Copied" : "Copy ID"}</button>}
            </div>
          )}
          <p>Enter opens, arrows move, Esc closes</p>
        </div>
      </div>
    </>
  )
}
