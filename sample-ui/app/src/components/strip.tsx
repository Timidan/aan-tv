import { Why } from "@/components/kpi"
import { MLink, press } from "@/components/motion"
import type { Source } from "@/lib/data"

const COLS: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" }
/** Figures in one strip, one line each: the figure, its label, and a "?" when there is a rule to read. */
export function Strip({ cells, className = "" }: { cells: { v: React.ReactNode; l: React.ReactNode; tip?: string; source?: Source; to?: string }[]; className?: string }) {
  return (
    <div className={`grid grid-cols-2 overflow-hidden rounded-sm border border-border bg-card md:grid-cols-3 ${COLS[Math.min(cells.length, 6)] ?? "lg:grid-cols-6"} [&>*+*]:border-l [&>*+*]:border-border ${className}`}>
      {cells.map((c, k) => {
        const body = <>
          <div className="num font-display text-[32px] leading-none text-bone">{c.v}</div>
          <div className="mt-1 flex items-start gap-1 font-mono text-[11px] leading-tight text-bone-3"><span>{c.l}</span>{c.tip && <span className="-my-1.5"><Why label={typeof c.l === "string" ? c.l : "this figure"} tip={c.tip} source={c.source} /></span>}</div>
        </>
        return c.to
          ? <MLink key={k} to={c.to} {...press} className="block px-4 py-3 transition-colors hover:bg-secondary">{body}</MLink>
          : <div key={k} className="px-4 py-3">{body}</div>
      })}
    </div>
  )
}
