import { useEffect, useRef, useState, type ReactNode } from "react"
import { Ago, Sum } from "@/components/live"
import { Logo } from "@/components/Logo"
import { headline } from "@/components/vara"
import { X } from "@phosphor-icons/react"
import { Link } from "react-router"
import { A, Word } from "@/look"
import { fmtBlock } from "@/components/between"
import { figure, fmtMoment, momentTip, short } from "@/lib/data"
import type { BridgeTransfer, LiveStatus, Waiting, WaitingKind } from "@/lib/live"
import { ALL_KINDS, READING, amountOf, list, whenOf } from "./words"
import "./waiting.css"

/** The server groups digits with a space, the site with a comma. */
export const commas = (s: string) => s.replace(/(\d)[  ](?=\d{3}(\D|$))/g, "$1,")

export function WaitingAmount({ kind, value }: Pick<Waiting, "kind" | "value">) {
  if (value === null) return null
  return kind === "bridge" ? <span className="whitespace-nowrap"><Logo of="WVARA" /> <Sum value={value} unit="WVARA">{amountOf({ kind, value })}</Sum></span> : <Sum value={value}>{figure(value)}</Sum>
}

/** One thing that waits, as a row of a list. */
export function WaitingRow({ w, now }: { w: Waiting; now: number }) {
  const when = whenOf(w, now)
  const title = commas(w.title), id = [w.who, w.other].find((x) => x && title.includes(short(x)))
  return (
    <Link to={w.href} className="lk-ticket" style={{ "--cols": "minmax(0, 1fr) auto" } as React.CSSProperties}>
      <span><b data-tip={id ?? undefined}>{headline(title)}</b><small>{w.action === null ? "Nobody can end this from Vara" : commas(w.action)}</small></span>
      <span className="wt-side">{w.value !== null && w.value !== "0" && <b><WaitingAmount kind={w.kind} value={w.value} /></b>}{when && <small data-tip={when.tip}>{when.text}</small>}</span>
    </Link>
  )
}

/** When the numbers were read, and every reason they may not be the whole answer. A kind that was never read and one whose
 *  last reading failed are named, so neither can pass for "nothing waiting". `failed` is the answer's own list; without it the status says which. */
export function Reading({ status = null, unread = [], kinds = ALL_KINDS, block, at, failed }: { status?: LiveStatus | null; unread?: WaitingKind[]; kinds?: WaitingKind[]; block?: number | null; at?: number | null; failed?: WaitingKind[] }) {
  const facts = kinds.map((k) => ({ k, fact: status?.facts[READING[k][0]] }))
  const old = facts.filter(({ k, fact }) => !unread.includes(k) && (failed ? failed.includes(k) : fact && !fact.ok))
  const oldest = facts.flatMap(({ fact }) => (fact?.block ? [fact] : [])).sort((a, b) => a.block! - b.block!)[0]
  const b = block ?? oldest?.block, t = at ?? oldest?.read_at
  return (
    <div className="lk-note wt-reading">
      {status?.stale && <p><b>No new block has been read since {status.head === null ? "an unknown block" : <span data-tip={status.head_ts === null ? undefined : momentTip(status.head_ts)}>block {fmtBlock(status.head)}</span>}. Everything here is as of then.</b></p>}
      {unread.length > 0 && <p><b>Not read: {list(unread.map((k) => READING[k][1]))}. There may be some.</b></p>}
      {old.map(({ k, fact }) => {
        const words = READING[k][1], was = fact?.block ?? b, when = fact?.read_at ?? t
        return <p key={k}><b>{words[0].toUpperCase() + words.slice(1)} could not be read the last time{when != null && <>, so they are shown as of {fmtMoment(when)}{was != null && <>, <span data-tip={`Read ${momentTip(when)}`}>block {fmtBlock(was)}</span></>}</>}.</b></p>
      })}
      {b != null && t != null && <p>Read <Ago ts={t} />, at <span data-tip={`Read ${momentTip(t)}`}>block {fmtBlock(b)}</span>.</p>}
    </div>
  )
}

/** One field for a name, a number or an address, as wide as what is typed into it. */
export function Find({ label, hint, value, error, digits, onChange }: { label: string; hint: string; value: string; /** only a number goes in, so a phone shows its number keys */ digits?: boolean; error?: string | false; onChange: (v: string) => void }) {
  // the address bar answers a moment after the key, so while a reader types the field keeps what was typed
  const [text, setText] = useState(value), field = useRef<HTMLInputElement>(null), type = (v: string) => { setText(v); onChange(v) }
  useEffect(() => { if (document.activeElement !== field.current) setText(value) }, [value])
  return <div className="lk-pick wt-find" data-set={!!value || undefined}>
    <label htmlFor="wt-find">{label}</label>
    <input id="wt-find" ref={field} value={text} placeholder={hint} spellCheck={false} autoComplete="off" inputMode={digits ? "numeric" : undefined} aria-invalid={!!error || undefined} aria-describedby={error ? "wt-error" : undefined} onChange={(e) => type(e.target.value)} />
    {value && <button type="button" aria-label="Clear" data-tip="Clear" onClick={() => type("")}><X size={14} weight="bold" aria-hidden /></button>}
    {error && <small id="wt-error" role="alert">{error}</small>}
  </div>
}
export function Select({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void }) {
  return <div className="lk-pick" data-set={!!value || undefined}><label htmlFor={`wt-${label}`}>{label}</label><select id={`wt-${label}`} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
}

/** Where a transfer to Ethereum stands. */
export const STANDS: Record<BridgeTransfer["state"], { word: string; tone?: "failed"; then: ReactNode }> = {
  delivered: { word: "Arrived", then: "Paid out or carried out on Ethereum." },
  ready: { word: "Ready to finish", then: "Anyone can send the last step on Ethereum. The receiver gets the tokens." },
  needs_root: { word: "Waiting for proof", then: "Ethereum has not been shown their block yet. The relay, a script, does that." },
  unknown: { word: "Cannot arrive yet", tone: "failed", then: "The last step fails when tested." },
}
export const Stands = ({ state }: { state: BridgeTransfer["state"] }) => <Word tone={STANDS[state].tone}>{STANDS[state].word}</Word>
/** Which side of the bridge is stopped, and what that stops. */
export const pausedSay = (b: { paused: boolean; paused_on_ethereum: boolean }) => [b.paused && "The bridge is paused on Vara. Nothing new is sent while it is.", b.paused_on_ethereum && "The bridge is paused on Ethereum. Nothing can be finished there while it is."].filter(Boolean).join(" ")
/** What it carries. A message without tokens is an order from the chain to its own bridge. */
export const carries = (t: Pick<BridgeTransfer, "amount" | "decimals" | "token">) => (t.amount === null || t.decimals === null ? "An order to the bridge" : `${figure(t.amount, t.decimals)} ${t.token ?? "tokens"}`)
export const Eth = ({ id, whole }: { id: string; whole?: boolean }) => <A to={`https://etherscan.io/address/${id}`} className="font-normal!" data-tip={whole ? undefined : id}>{whole ? id : short(id)}</A>
