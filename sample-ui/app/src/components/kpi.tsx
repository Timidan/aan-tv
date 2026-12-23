import { MLink, press } from "@/components/motion"
import { Info } from "@/components/viz"
import { Unavailable } from "@/Shell"
import { SOURCE_LABEL, STORAGE_STATE, n, type Source } from "@/lib/data"

/** "+3 · previous 0", "−2 · previous 5", "no change · previous 4": the change with the previous value printed; both 0
 *  reads "none recorded in either window". No colour, no glyph: more is not better here. */
export const deltaText = (current: number, previous: number) => {
  if (current === 0 && previous === 0) return "none recorded in either window"
  const diff = current - previous
  return `${diff === 0 ? "no change" : `${diff > 0 ? "+" : "−"}${n(Math.abs(diff))}`}\u00a0· previous ${n(previous)}`
}
/** A reading that was taken and found no entry: the storage vocabulary's glyph and words, never a number and never the Unavailable block. */
export function Quiet({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-2"><span aria-hidden style={{ color: STORAGE_STATE.absent.tone }}>{STORAGE_STATE.absent.glyph}</span>{children}</span>
}

/** The "?" beside a label: the source first, then the rule. One component draws every "?" on the site. */
export function Why({ label, tip, source }: { label: string; tip: string; source?: Source }) {
  return <Info label={label}>{source && <div className="mb-1 text-soft">{SOURCE_LABEL[source]}</div>}{tip}</Info>
}

/** One figure printed on the surface: its name, the number, one short line. `to` makes the number a link. */
function Figure({ label, tip, source, to, children }: { label: string; tip?: string; source?: Source; to?: string; children: React.ReactNode }) {
  return (
    <div className="lk-figure">
      <div className="lk-figure-name"><span>{label}</span>{tip && <Why label={label} tip={tip} source={source} />}</div>
      {to ? <MLink to={to} {...press} className="lk-figure-link">{children}</MLink> : children}
    </div>
  )
}

/** One figure with its drawing beside it and a legend under the drawing. Anything longer than a line belongs in the "?". */
export function KpiWide({ label, value, sub, tip, source, legend, to, children }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tip?: string; source?: Source; legend?: React.ReactNode; to?: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-x-8 gap-y-3 py-5 sm:grid-cols-[minmax(0,220px)_1fr]">
      <Figure label={label} tip={tip} source={source} to={to}><b className="num">{value}</b>{sub && <small>{sub}</small>}</Figure>
      <div className="min-w-0 self-center">{children}{legend && <div className="mt-2 text-[14px] leading-snug text-soft">{legend}</div>}</div>
    </div>
  )
}

export function Kpi({ label, value, quiet, format = n, sub, delta, tip, to, source, asOf }: {
  label: string
  /** null means we could not take the reading; it never renders as 0. */
  value: number | null
  /** a reading that was taken and found no entry, in words; shown in place of the value */
  quiet?: string
  format?: (v: number) => React.ReactNode
  sub?: string
  delta?: { current: number; previous: number }
  tip?: string
  to?: string
  source?: Source
  asOf?: string
}) {
  return (
    <Figure label={label} tip={tip} source={source} to={to}>
      {quiet ? <Quiet>{quiet}</Quiet> : value === null ? <Unavailable why={sub} /> : <>
        <b className="num">{format(value)}</b>
        {asOf && <small>{asOf}</small>}
        {(delta || sub) && <small>{delta && deltaText(delta.current, delta.previous)}{delta && sub && "\u00a0· "}{sub}</small>}
      </>}
    </Figure>
  )
}
