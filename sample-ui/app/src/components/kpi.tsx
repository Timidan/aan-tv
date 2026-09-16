import { Link } from "react-router"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SourceTag, Unavailable } from "@/Shell"
import { SOURCE_LABEL, STORAGE_STATE, n, type Source } from "@/lib/data"

export function Spark({ values, color = "var(--series-1)", height = 28, labels }: { values: number[]; color?: string; height?: number; labels?: string[] }) {
  const mx = Math.max(...values, 1)
  const w = values.length * 4
  const read = values.map((v, i) => (labels?.[i] ? `${labels[i]}: ${v}` : String(v))).join(", ")
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="block h-7 w-full" preserveAspectRatio="none" role="img">
      <title>{read}</title>
      {values.map((v, i) => (
        <rect key={i} x={i * 4} y={height - Math.max((v / mx) * height, v ? 1.5 : 0.8)} width={3} height={Math.max((v / mx) * height, v ? 1.5 : 0.8)} fill={v ? color : "var(--grid)"} rx={0.5} />
      ))}
    </svg>
  )
}

/** "+3 · previous 0", "−2 · previous 5", "no change · previous 4": the change with the previous value printed; both 0
 *  reads "none recorded in either window". No colour, no glyph: more is not better here. */
export const deltaText = (current: number, previous: number) => {
  if (current === 0 && previous === 0) return "none recorded in either window"
  const diff = current - previous
  return `${diff === 0 ? "no change" : `${diff > 0 ? "+" : "−"}${n(Math.abs(diff))}`}\u00a0· previous ${n(previous)}`
}
/** A reading that was taken and found no entry: the storage vocabulary's "no entry" glyph and words, never a number and never the Unavailable block. */
export function Quiet({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-bone"><span aria-hidden style={{ color: STORAGE_STATE.absent.tone }}>{STORAGE_STATE.absent.glyph}</span>{children}</span>
}

export function Kpi({ label, value, quiet, format = n, sub, delta, spark, sparkColor, tip, to, source, asOf, sourceInTip = false }: {
  label: string
  /** null means we could not take the reading; it never renders as 0. */
  value: number | null
  /** a reading that was taken and found no entry, in words; shown in place of the value */
  quiet?: string
  format?: (v: number) => React.ReactNode
  sub?: string
  delta?: { current: number; previous: number }
  spark?: number[]
  sparkColor?: string
  tip?: string
  to?: string
  source?: Source
  asOf?: string
  /** on a dense page the source goes into the "?" tooltip instead of a line of its own */
  sourceInTip?: boolean
  /** accepted for call-site compatibility; there is no entrance animation to stagger. */
  i?: number
}) {
  const inner = (
    <>
      <div className="label flex items-start justify-between gap-2">
        <span>{label}</span>
        {tip && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label={`How ${label.toLowerCase()} is computed`} className="-m-1.5 grid size-6 shrink-0 place-items-center rounded-[2px] leading-none text-bone-3 hover:text-bone">?</button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-sm leading-relaxed">{sourceInTip && source && <div className="mb-1 font-mono text-[11px] text-bone-2">{SOURCE_LABEL[source]}</div>}{tip}</TooltipContent>
          </Tooltip>
        )}
      </div>
      {quiet ? (
        <div className="mt-2"><Quiet>{quiet}</Quiet></div>
      ) : value === null ? (
        <div className="mt-2"><Unavailable why={sub} /></div>
      ) : (
        <>
          <div className="num mt-1 font-display text-[44px] leading-none text-bone">{format(value)}</div>
          {asOf && <div className="mt-1 font-mono text-[12px] text-bone-3">{asOf}</div>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* the one rule for "·": it ends a line and never starts one, so it travels with the text before it */}
            {delta && <span className="font-mono text-[12px] text-bone-2">{deltaText(delta.current, delta.previous)}{sub && <span className="text-bone-3" aria-hidden>{"\u00a0·"}</span>}</span>}
            {sub && <span className="font-mono text-[12px] text-bone-2">{sub}</span>}
          </div>
          {spark && <div className="mt-2"><Spark values={spark} color={sparkColor} /></div>}
        </>
      )}
      {source && !sourceInTip && <div className="mt-auto pt-1.5"><SourceTag source={source} /></div>}
    </>
  )
  const cls = "flex flex-col rounded-sm border border-border bg-card p-3.5"
  return to
    ? <Link to={to} className={`${cls} transition-colors hover:border-bone-3`}>{inner}</Link>
    : <div className={cls}>{inner}</div>
}
