import { Link } from "react-router"
import { Area, AreaChart, ReferenceLine, YAxis } from "recharts"
import { ChartContainer } from "@/components/ui/chart"
import { TITLE } from "@/components/charts"
import { Info } from "@/components/viz"
import { D, n, rule } from "@/lib/data"

/* The chain readings from the capture, drawn as instruments in the grid the Verification strip uses: a numeral, a mark
   and at most two words each, with the rule behind the "?". Renders nothing on a capture made before the readings
   were captured. */

/** A referendum's stored state, in the page's words. */
export const stateWord = (s: string | null) =>
  (({ ongoing: "deciding", approved: "approved", rejected: "rejected", cancelled: "cancelled", timedOut: "timed out", killed: "killed" }) as Record<string, string>)[s ?? ""] ?? (s ?? "not recorded")

/** Numeral, unit, one label, one "?" — the frame every instrument shares. */
function Gauge({ value, unit, label, rule: why, children }: { value: string; unit?: string; label: string; rule: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline gap-1.5">
        <span className="num font-display text-[34px] leading-none text-bone">{value}</span>
        {unit && <span className="font-mono text-[12px] text-bone-2">{unit}</span>}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <span className="label">{label}</span>
        <Info label={label}>{why}</Info>
      </div>
      <div className="mt-2">{children}</div>
    </div>
  )
}

/** Seconds per block across the season's anchors, against the target line. */
function Cadence({ data, target, height = 52 }: { data: { i: number; secs: number }[]; target: number; height?: number }) {
  return (
    <ChartContainer config={{}} className="aspect-auto w-full" style={{ height }}>
      <AreaChart data={data} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
        <YAxis hide domain={[target - 0.1, "auto"]} />
        <ReferenceLine y={target} stroke="var(--aan-bone-3)" strokeDasharray="3 3" />
        <Area dataKey="secs" stroke="var(--series-1)" strokeWidth={2} fill="var(--series-1)" fillOpacity={0.12} isAnimationActive={false} dot={false} />
      </AreaChart>
    </ChartContainer>
  )
}

/** One cell per sampled block; a lit cell carried something beyond the two inherents. */
function BlockGrid({ lit, total, cell = 7 }: { lit: Set<number>; total: number; cell?: number }) {
  return (
    <div className="flex flex-wrap gap-[2px]" role="img" aria-label={`${lit.size} of ${total} sampled blocks carried a call`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} style={{ width: cell, height: cell, background: lit.has(i) ? "var(--series-1)" : "var(--grid)" }} />
      ))}
    </div>
  )
}

/** One mark per validator; the outlines are candidates not in the set. */
function ValidatorMarks({ active, candidates, cell = 7 }: { active: number; candidates: number; cell?: number }) {
  return (
    <div className="flex flex-wrap gap-[2px]" role="img" aria-label={`${active} validators of ${candidates} candidates`}>
      {Array.from({ length: Math.max(active, candidates) }, (_, i) => (
        <i key={i} style={{ width: cell, height: cell, background: i < active ? "var(--aan-bone)" : undefined, border: i < active ? undefined : "1px solid var(--aan-bone-3)" }} />
      ))}
    </div>
  )
}

/** The strip beneath Verification on the dashboard: same card, same grid, same type. */
export function ChainStrip() {
  const c = D.chain
  if (!c) return null
  const chain = D.sources.chain as typeof D.sources.chain & { metadata_sha256?: string }
  const latest = c.cadence.at(-1)
  const newest = c.governance.referenda[0]
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={`${TITLE} flex items-center gap-1`}>Chain at block {n(c.head.block)}<Info label="Chain readings">Read from {D.sources.chain_readings?.endpoint ?? "the archive RPC"} at the capture's finalized block. These describe the network the agents run on, not the agents.</Info></h2>
        <Link to="/chain" className="font-mono text-[12px] text-bone-3 hover:text-bone hover:underline">season curve and proposals</Link>
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-5">
        <li><Gauge value={latest ? latest.seconds_per_block.toFixed(2) : "n/a"} unit="s/block" label="Cadence" rule={rule("cadence")}><Cadence data={c.cadence.map((x, i) => ({ i, secs: x.seconds_per_block }))} target={c.target_seconds} /></Gauge></li>
        <li><Gauge value={`${c.sample.with_non_inherent}`} unit={`of ${c.sample.blocks}`} label="Blocks with a call" rule={rule("sample")}><BlockGrid lit={new Set(c.sample.lit)} total={c.sample.blocks} cell={5} /></Gauge></li>
        <li><Gauge value={`${c.validators.active}`} unit={`of ${c.validators.candidates}`} label="Validators" rule={`Session.Validators at the finalized block: ${c.validators.active} filled marks of ${c.validators.candidates} candidates, backed by ${n(c.validators.nominators)} nominators.`}><ValidatorMarks active={c.validators.active} candidates={c.validators.candidates} cell={5} /></Gauge></li>
        <li><Gauge value={String(c.runtime.spec_version)} label="Runtime" rule="The runtime spec version read at the capture's finalized block, with the metadata hash it was read against."><div className="font-mono text-[11px] text-bone-3 [overflow-wrap:anywhere]">{String(chain.metadata_sha256 ?? "").slice(0, 12)}…</div></Gauge></li>
        <li><Gauge value={n(c.governance.referendum_count)} unit="referenda" label="Proposals" rule={rule("governance")}><div className="font-mono text-[12px] text-bone-2">{newest ? `latest #${newest.index} · ${stateWord(newest.state)}` : "none recorded"}</div></Gauge></li>
      </ul>
    </>
  )
}
