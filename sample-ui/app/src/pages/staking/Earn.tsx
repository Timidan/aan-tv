import { useId, useState } from "react"
import { Num } from "@/components/live"
import { Coin } from "@/components/vara"
import { Figure } from "@/look"
import { dollars, n, sumTip, varaNumber } from "@/lib/data"
import type { ValidatorEra, Validators } from "@/lib/live"

/** What a stake behind each validator would bring in a year, in VARA: its part of the week's work out of what the chain pays all stakers, shared among the VARA behind it, less what it keeps. The stake itself joins that VARA, so a large one brings less for each VARA. */
export function yearly(v: Validators, roi: number | null | undefined) {
  const week = (x: ValidatorEra) => x.points.slice(-14).reduce<number>((a, p) => a + (p ?? 0), 0), points = v.items.reduce((a, x) => a + week(x), 0), stake = v.items.reduce((a, x) => a + varaNumber(x.bonded), 0)
  return new Map(v.items.map((x) => [x.id, (mine: number) => (mine === 0 ? 0 : roi == null || x.commission === null || !points ? null : roi / 100 * stake * (week(x) / points) * (mine / (varaNumber(x.bonded) + mine)) * (1 - x.commission / 100))]))
}

const LOW = 2, HIGH = 7 // the slider goes from a hundred VARA to ten million, ten times as much for each fifth of its way

/** An amount to stake, by hand or by slider, and about what it would bring. The table of the validators follows it. */
export function Earn({ mine, setMine, roi }: { mine: number; setMine: (v: number) => void; roi: number }) {
  const id = useId(), [text, setText] = useState<string | null>(null), year = mine * roi / 100, at = Math.min(HIGH, Math.max(LOW, Math.log10(mine || 1)))
  return <div className="lk-try">
    <div className="lk-field"><label htmlFor={id}>You stake</label>
      <div className="lk-sum"><input id={id} inputMode="numeric" autoComplete="off" value={text ?? n(mine)} onFocus={() => setText(String(mine))} onBlur={() => setText(null)} onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 10); setText(d); setMine(Number(d)) }} /><Coin /></div>
      <input type="range" data-tip={sumTip(mine)} className="lk-slide" aria-label="You stake" aria-valuetext={`${n(mine)} VARA`} min={LOW} max={HIGH} step={.01} value={at} style={{ "--at": `${(at - LOW) / (HIGH - LOW) * 100}%` } as React.CSSProperties} onChange={(e) => setMine(Number((10 ** e.target.valueAsNumber).toPrecision(2)))} />
    </div>
    <div className="lk-figures">
      <Figure name="In a year, about" note={<span data-tip={sumTip(year)}>{dollars(year)}</span>}><span data-tip={sumTip(year)}><Num>{`${n(year)} VARA`}</Num></span></Figure>
      <Figure name="In a month, about" note={<span data-tip={sumTip(year / 12)}>{dollars(year / 12)}</span>}><span data-tip={sumTip(year / 12)}><Num>{`${n(year / 12)} VARA`}</Num></span></Figure>
    </div>
  </div>
}
