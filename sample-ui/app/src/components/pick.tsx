import { useId, useMemo, useState } from "react"
import { X } from "@phosphor-icons/react"
import { nameOf, useNames } from "@/components/between"
import type { Hex, PairParty } from "@/lib/live"

const HEX = /^0x[0-9a-f]{64}$/i
/** A filter for one address: type a name or paste an address, or pick from those that were busy. */
export function Pick({ label, none, value, parties, onSet }: { label: string; /** what it says while nothing is chosen: "anyone" */ none: string; value: Hex | null; parties: readonly PairParty[]; onSet: (id: Hex | null) => void }) {
  const [text, setText] = useState<string | null>(null), name = useNames(value ?? "0x").name, id = useId()
  const known = useMemo(() => parties.slice(0, 300).map((x) => [x.id, nameOf(x.id, x.kind === "program").name] as const), [parties])
  const take = (v: string) => {
    const hit = HEX.test(v.trim()) ? v.trim().toLowerCase() as Hex : known.find(([, x]) => x.toLowerCase() === v.trim().toLowerCase())?.[0]
    if (hit) { setText(null); onSet(hit) } else setText(v)
  }
  // Enter takes the busiest one with the typed letters in its name or its address
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const v = text?.trim().toLowerCase()
    if (e.key === "Escape") setText(null)
    if (e.key !== "Enter" || !v) return
    const hit = known.find(([x, y]) => y.toLowerCase().includes(v) || x.startsWith(v))
    if (hit) { setText(null); onSet(hit[0]) } else { e.currentTarget.setCustomValidity("Nobody by that name wrote or got a message in this time"); e.currentTarget.reportValidity() }
  }
  return <div className="lk-pick" data-set={!!value || undefined}>
    <label htmlFor={id}>{label}</label>
    <input id={id} list={`${id}l`} value={text ?? (value ? name : "")} placeholder={none} spellCheck={false} autoComplete="off" onFocus={(e) => e.target.select()} onBlur={() => setText(null)} onKeyDown={enter} onChange={(e) => { e.target.setCustomValidity(""); take(e.target.value) }} />
    {value && <button type="button" aria-label={`${label}: ${none}`} onClick={() => { setText(null); onSet(null) }}><X size={14} weight="bold" aria-hidden /></button>}
    <datalist id={`${id}l`}>{known.map(([x, y]) => <option key={x} value={x}>{y}</option>)}</datalist>
  </div>
}
