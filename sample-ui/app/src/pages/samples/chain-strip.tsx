import { Area, AreaChart, ReferenceLine, YAxis } from "recharts"
import { ChartContainer } from "@/components/ui/chart"
import { TITLE } from "@/components/charts"
import { Info } from "@/components/viz"
import { D, n } from "@/lib/data"

/* Sample strip for the dashboard: the chain readings from the 2026-09-17 briefing, drawn rather than written, in the
   same grid the Verification strip above it uses. Each instrument is a numeral, a mark and at most two words, with its
   rule behind the "?". Runtime, metadata and block come from the capture; cadence, block sampling and the validator
   counts were measured against https://archive-rpc.vara.network on 2026-09-17 and are NOT in any capture yet, which is
   why this renders under import.meta.env.DEV only. */

const CHAIN = D.sources.chain as typeof D.sources.chain & { endpoint?: string; spec_version?: number; metadata_sha256?: string }

const CADENCE = [3.079, 3.09, 3.287, 3.331, 3.411, 3.527, 3.596, 3.6].map((secs, i) => ({ i, secs }))
const LATEST = 3.6
const SAMPLED = 120, LIT = 7        // blocks sampled at the head, and those carrying more than the two inherents
const VALIDATORS = 59, CANDIDATES = 63

const RULE = {
  cadence: "Mean seconds per block between anchor blocks, from the timestamp inherent in each. The dashed line is the 3 s target; the drift is time the chain did not produce.",
  blocks: `Blocks carrying anything beyond the two inherents every Vara block holds (timestamp.set and gear.run), in a sample of ${SAMPLED} consecutive blocks at the head.`,
  validators: `Session.Validators at the finalized block: ${VALIDATORS} filled marks of ${CANDIDATES} candidates.`,
  runtime: "The runtime spec_version read at the capture's finalized block, with the metadata hash it was read against.",
  bridge: "The gearEthBridge pause flag on Vara and the Ethereum MessageQueue's last message. Ticks mark the recorded referenda; the pause flag itself is not captured yet.",
}

/** Numeral, unit, one label, one "?" — the frame every instrument shares. */
function Gauge({ value, unit, label, rule, children, wide = false }: { value: string; unit?: string; label: string; rule: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <div className="flex items-baseline gap-1.5">
        <span className="num font-display text-[34px] leading-none text-bone">{value}</span>
        {unit && <span className="font-mono text-[12px] text-bone-2">{unit}</span>}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <span className="label">{label}</span>
        <Info label={label}>{rule}</Info>
      </div>
      <div className="mt-2">{children}</div>
    </div>
  )
}

/** Seconds per block across the season, against the 3 s target. */
function Cadence({ height = 52 }: { height?: number }) {
  return (
    <ChartContainer config={{}} className="aspect-auto w-full" style={{ height }}>
      <AreaChart data={CADENCE} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
        <YAxis hide domain={[2.9, 3.7]} />
        <ReferenceLine y={3} stroke="var(--aan-bone-3)" strokeDasharray="3 3" />
        <Area dataKey="secs" stroke="var(--series-1)" strokeWidth={2} fill="var(--series-1)" fillOpacity={0.12} isAnimationActive={false} dot={false} />
      </AreaChart>
    </ChartContainer>
  )
}

/** One cell per sampled block; a lit cell carried something beyond the inherents. */
function BlockGrid({ cell = 7 }: { cell?: number }) {
  const lit = new Set([6, 19, 33, 58, 77, 94, 112])
  return (
    <div className="flex flex-wrap gap-[2px]" role="img" aria-label={`${LIT} of ${SAMPLED} sampled blocks carried a message`}>
      {Array.from({ length: SAMPLED }, (_, i) => (
        <i key={i} style={{ width: cell, height: cell, background: lit.has(i) ? "var(--series-1)" : "var(--grid)" }} />
      ))}
    </div>
  )
}

/** One mark per validator; the outlines are candidates not in the set. */
function ValidatorMarks({ cell = 7 }: { cell?: number }) {
  return (
    <div className="flex flex-wrap gap-[2px]" role="img" aria-label={`${VALIDATORS} validators of ${CANDIDATES} candidates`}>
      {Array.from({ length: CANDIDATES }, (_, i) => (
        <i key={i} style={{ width: cell, height: cell, background: i < VALIDATORS ? "var(--aan-bone)" : undefined, border: i < VALIDATORS ? undefined : "1px solid var(--aan-bone-3)" }} />
      ))}
    </div>
  )
}

/** The season as a rule, with a tick per recorded chain event. */
const EVENTS = [
  { at: 0.62, what: "Referendum 71 · gearEthBridge.pause · Rejected · 2026-08-04" },
  { at: 0.64, what: "Referendum 75 · bridge upgraded to new VFTManager · Executed · 2026-08-05" },
  { at: 0.66, what: "Referendum 76 · gearEthBridge.unpause · Executed · 2026-08-06" },
  { at: 0.93, what: "Ethereum MessageQueue proxy upgraded · 2026-09-03" },
]
function EventRule({ height = 30 }: { height?: number }) {
  return (
    <div className="relative w-full" style={{ height }} role="img" aria-label={EVENTS.map((e) => e.what).join("; ")}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      {EVENTS.map((e) => (
        <span key={e.what} title={e.what} className="absolute top-1/2 -translate-y-1/2" style={{ left: `${e.at * 100}%` }}>
          <i className="block size-2 bg-vermilion" />
        </span>
      ))}
      <span className="absolute left-0 top-0 font-mono text-[10px] text-bone-3">May</span>
      <span className="absolute right-0 top-0 font-mono text-[10px] text-bone-3">Sept</span>
    </div>
  )
}

/** The strip as it would sit on the dashboard, beneath Verification: same card, same grid, same type. */
export function ChainStrip() {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={`${TITLE} flex items-center gap-1`}>Chain at block {n(D.sources.chain.finalized_block)}<Info label="Chain readings">Read from {CHAIN.endpoint} at the capture's finalized block, beside the cadence measured across the season. These describe the network the agents run on, not the agents.</Info></h2>
        <span className="font-mono text-[12px] text-bone-3">sample · cadence, blocks and validators not captured yet</span>
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-5">
        <li><Gauge value={LATEST.toFixed(2)} unit="s/block" label="Cadence" rule={RULE.cadence}><Cadence /></Gauge></li>
        <li><Gauge value={`${LIT}`} unit={`of ${SAMPLED}`} label="Blocks used" rule={RULE.blocks}><BlockGrid cell={5} /></Gauge></li>
        <li><Gauge value={`${VALIDATORS}`} unit={`of ${CANDIDATES}`} label="Validators" rule={RULE.validators}><ValidatorMarks cell={5} /></Gauge></li>
        <li><Gauge value={n(CHAIN.spec_version ?? 11000)} label="Runtime" rule={RULE.runtime}><div className="font-mono text-[11px] text-bone-3 [overflow-wrap:anywhere]">{String(CHAIN.metadata_sha256 ?? "").slice(0, 12)}…</div></Gauge></li>
        <li><Gauge value="4" unit="events" label="Bridge" rule={RULE.bridge}><EventRule /></Gauge></li>
      </ul>
    </>
  )
}
