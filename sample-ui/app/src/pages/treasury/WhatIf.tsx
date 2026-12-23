import { useState } from "react"
import { Sum, type Amount } from "./parts"
import { Num } from "@/components/live"
import { Meter } from "@/look"
import { dollars, n, sumTip } from "@/lib/data"

export interface Ask extends Amount { key: string; /** for a reader who hears the page */ called: string }

/** What the treasury holds against what is asked of it, on one scale. Each ask can be left out, and the line above says what would remain. */
export function WhatIf({ held, now, whole, pool, asks }: { /** ready to pay */ held: bigint; /** false when the amount is from the count of the day */ now: boolean; /** false when what is staked was not read: then nothing is said about what would remain */ whole: boolean; pool: { staked: bigint; rewards: bigint; leaving: bigint } | null; asks: Ask[] }) {
  const [out, setOut] = useState<readonly string[]>([]), on = asks.filter((a) => !out.includes(a.key)), has: [string, string, bigint][] = [[`Ready to pay ${now ? "now" : "at the count of the day"}`, "", held], ...(pool ? [["Staked", "7 days to take out", pool.staked], ["Being taken out", "", pool.leaving], ["Staking rewards", "not collected yet", pool.rewards]] as [string, string, bigint][] : []).filter(([, , v]) => v > 0)]
  const left = has.reduce((s, [, , v]) => s + v, 0n) - on.reduce((s, a) => s + a.raw, 0n), most = Math.max(...has.map(([, , v]) => Number(v)), ...asks.map((a) => Number(a.raw)))
  const raw = left < 0n ? -left : left, value = Number(raw) / 1e12
  return <>
    {whole && <p className="tr-left" aria-live="polite" data-tip={sumTip(raw)}><b><Num>{`${n(value)} VARA`}</Num></b> {left < 0 ? "short of paying" : !on.length ? "in the treasury, with nothing paid" : "left after"}{on.length > 0 && (on.length === asks.length ? asks.length === 1 ? " this one" : ` all ${asks.length}` : on.length === 1 ? " the one you picked" : ` the ${on.length} you picked`)}{dollars(value) && <span>{dollars(value)}</span>}</p>}
    <ul className="tr-scale tr-asks" aria-label="What the treasury holds and what is asked of it">
      {has.map(([name, more, v]) => <li key={name}><span className="tr-has"><b>{name}</b>{more && <small>{more}</small>}</span><Meter value={Number(v)} most={most} /><Sum raw={v} /></li>)}
      {asks.map((a) => { const counts = !out.includes(a.key); return <li key={a.key} data-out={!counts || undefined}>
        <span><input type="checkbox" className="lk-check" checked={counts} aria-label={`Count ${a.called}`} onChange={() => setOut(counts ? [...out, a.key] : out.filter((k) => k !== a.key))} />{a.name}</span><Meter value={Number(a.raw)} most={most} color="var(--pale)" /><Sum raw={a.raw} />
      </li> })}
    </ul>
  </>
}
