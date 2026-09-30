import { MLink, press } from "@/components/motion"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Unavailable } from "@/Shell"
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

/** The "?" beside a label: the source first, then the rule, in the tooltip. */
export function Why({ label, tip, source }: { label: string; tip: string; source?: Source }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={`How ${label.toLowerCase()} is computed`} className="-m-1.5 grid size-6 shrink-0 place-items-center rounded-[2px] leading-none text-bone-3 hover:text-bone">?</button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-sm leading-relaxed">{source && <div className="mb-1 font-mono text-[11px] text-bone-2">{SOURCE_LABEL[source]}</div>}{tip}</TooltipContent>
    </Tooltip>
  )
}

/** A wide tile: the figure and one short line on the left, its drawing on the right at a readable size with a legend.
 *  Anything longer than a line belongs in the "?". */
export function KpiWide({ label, value, sub, tip, source, legend, to, children }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tip?: string; source?: Source; legend?: React.ReactNode; to?: string; children: React.ReactNode }) {
  const figure = <>
    <div className="num mt-1 font-display text-[40px] leading-none text-bone">{value}</div>
    {sub && <div className="mt-1 font-mono text-[11px] leading-snug text-bone-3">{sub}</div>}
  </>
  return (
    <div className="grid gap-4 rounded-sm border border-border bg-card p-4 sm:grid-cols-[minmax(0,200px)_1fr]">
      <div>
        <div className="label flex items-start justify-between gap-2"><span>{label}</span>{tip && <Why label={label} tip={tip} source={source} />}</div>
        {to ? <MLink to={to} {...press} className="-mx-2 block rounded-[2px] px-2 pb-1 transition-colors hover:bg-secondary">{figure}</MLink> : figure}
      </div>
      <div className="min-w-0 self-center">{children}{legend && <div className="mt-1.5 font-mono text-[11px] leading-snug text-bone-3">{legend}</div>}</div>
    </div>
  )
}

export function Kpi({ label, value, quiet, format = n, sub, delta, spark, sparkColor, tip, to, source, asOf }: {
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
  /** named at the top of the "?" tooltip; never a line of its own on the tile */
  /** accepted for call-site compatibility; there is no entrance animation to stagger. */
  i?: number
}) {
  const head = (
    <div className="label flex items-start justify-between gap-2">
      <span>{label}</span>
      {tip && <Why label={label} tip={tip} source={source} />}
    </div>
  )
  const body = quiet ? (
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
  )
  const cls = "flex flex-col rounded-sm border border-border bg-card p-3.5"
  // only the figure is the link, as in KpiWide, so the "?" beside the label explains instead of navigating
  return (
    <div className={to ? `${cls} transition-colors hover:border-bone-3` : cls}>
      {head}
      {to ? <MLink to={to} {...press} className="-mx-2 block rounded-[2px] px-2 pb-1 transition-colors hover:bg-secondary">{body}</MLink> : body}
    </div>
  )
}
