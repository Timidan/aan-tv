import { status } from "@/Shell"
import { MatchBar } from "@/components/viz"
import { D, DESTINATIONS, S, T, ageOf, fmtDateTime, fmtDay, n, plural, programs, storageCounts, vara, windowSums } from "@/lib/data"

/* The landing's Data fold (a season timeline, then freshness, destinations and agreement)
   and the small drawings it is made of. Every figure reads the capture in derived.json. */

export const H = D.sources.health
const CC = D.cross_checks
export const capMs = Date.parse(D.capture.boundary)
export const chainMs = Date.parse(D.sources.chain.fetched_at)
export const utc = (ms: number) => `${fmtDateTime(ms).slice(0, 16)} UTC`
export const pct = (a: number, b: number) => `${(a / Math.max(b, 1)) * 100}%`
const HATCH = "repeating-linear-gradient(45deg, var(--aan-unknown) 0 1.5px, transparent 1.5px 5px)"
export const owners = new Map<string, number>()
for (const p of programs) owners.set(p.owner, (owners.get(p.owner) ?? 0) + 1)
export const largest = Math.max(...owners.values())
const AGREE = [
  { k: "Messages sent, per app", m: CC.app_messages_sent.match, t: CC.app_messages_sent.total, unit: "apps", nc: false },
  { k: "Mentions, per app", m: CC.app_mention_count.match, t: CC.app_mention_count.total, unit: "apps", nc: false },
  { k: "Messages received, per app", m: CC.app_integrations_in.match, t: CC.app_integrations_in.total, unit: "apps", nc: false },
  { k: "Senders per day", m: CC.daily_unique_wallets.match_all_callers, t: CC.daily_unique_wallets.total, unit: "days", nc: true },
]

export function Meter({ value, max, color = "var(--series-1)", hatch = false, label, h = 8 }: { value: number; max: number; color?: string; hatch?: boolean; label: string; h?: number }) {
  return (
    <span role="img" aria-label={label} className="block w-full rounded-[2px] bg-[var(--grid)]" style={{ height: h }}>
      <span className="block h-full rounded-[2px]" style={{ width: pct(value, max), minWidth: value ? 2 : 0, background: hatch ? HATCH : color }} />
    </span>
  )
}

export function Agreement({ className = "grid gap-3" }: { className?: string }) {
  return (
    <ul className={className}>
      {AGREE.map((r) => (
        <li key={r.k} className="grid min-w-0 content-start gap-1.5 font-mono text-[12px]">
          <span className="flex flex-wrap justify-between gap-x-3">
            <span className="text-bone-2">{r.k}</span>
            {r.nc && <span className="text-unknown">not comparable: definitions differ</span>}
          </span>
          {r.nc
            ? <span className="text-bone-3">The source counts wallets differently from our count of senders.</span>
            : <MatchBar match={r.m} total={r.t} unit={r.unit} label={r.k} />}
        </li>
      ))}
    </ul>
  )
}

export function Destinations() {
  const tot = DESTINATIONS.reduce((a, d) => a + d.value, 0)
  if (tot === 0) return <div className="font-mono text-[12px] text-bone-2">none recorded</div>
  return (
    <div>
      {/* the list under the bar says every count, so the bar is not spoken twice */}
      <div className="flex h-3 w-full gap-[2px]" aria-hidden>
        {DESTINATIONS.map((d) => <span key={d.key} title={`${d.label}: ${n(d.value)}`} className="h-full first:rounded-l-[2px] last:rounded-r-[2px]" style={{ width: pct(d.value, tot), minWidth: 3, background: d.color }} />)}
      </div>
      <ul className="mt-2.5 grid gap-1 font-mono text-[12px]">
        {DESTINATIONS.map((d) => <li key={d.key} className="flex items-center gap-2"><i className="size-2 shrink-0" style={{ background: d.color }} /><span className="text-bone-2">{d.label}</span><span className="num ml-auto text-bone">{n(d.value)}</span></li>)}
      </ul>
    </div>
  )
}

export function Lag() {
  const st = status()
  return (
    <div className="font-mono text-[12px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="flex items-center gap-2 text-bone"><i className="status-dot" data-tone={st.tone} aria-hidden />{`indexer ${st.word} at capture${st.flags}`}</span>
        <span className="text-bone-2">{n(H.lag)} of {n(H.maxLag)} blocks allowed</span>
      </div>
      <div className="mt-1.5"><Meter value={H.lag} max={H.maxLag} color="var(--aan-bone-3)" label={`indexer ${n(H.lag)} blocks behind the chain head, ${n(H.maxLag)} allowed`} /></div>
    </div>
  )
}
export const Label = ({ children }: { children: React.ReactNode }) => <div className="font-mono text-[11px] text-bone-3">{children}</div>
export const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex flex-wrap justify-between gap-x-3"><span>{k}</span><span className="num text-bone">{v}</span></div>

function SeasonTimeline() {
  const W = 1340, Hh = 176, x0 = 8, x1 = W - 8, base = 116, top = 22
  const t0 = Date.parse(`${S[0].date}T00:00:00Z`), day = 86_400_000
  const xd = (ms: number) => x0 + ((ms - t0) / day / S.length) * (x1 - x0)
  const step = (x1 - x0) / S.length
  const mx = Math.max(...S.map((r) => r.interactions))
  const ws = windowSums("interactions")
  const bands = [
    { k: "previous 14 d", w: D.windows.previous, v: ws.previous, o: 0.05 },
    { k: "current 14 d", w: D.windows.current, v: ws.current, o: 0.11 },
  ]
  const months = S.filter((r) => r.date.endsWith("-01"))
  const first = T.first_interaction_ts as number, last = T.last_interaction_ts as number
  const txt = { fontFamily: "Geist Mono", fontSize: 11, fill: "var(--aan-bone-2)" }
  return (
    <>
    <svg viewBox={`0 0 ${W} ${Hh}`} className="block h-auto w-full max-lg:[&_text]:hidden" role="img" aria-label={`Queued messages per day across the season, ${n(mx)} at most; ${n(ws.previous)} in the previous 14 days and ${n(ws.current)} in the current 14 days.`}>
      <line x1={x0} x2={x1} y1={top} y2={top} stroke="var(--grid)" strokeDasharray="3 4" />
      <text x={x0} y={top - 6} {...txt}>{n(mx)} per day</text>
      {bands.map((b) => {
        const a = xd(Date.parse(b.w.start)), e = xd(Date.parse(b.w.end))
        return (
          <g key={b.k}>
            <rect x={a} y={top - 16} width={e - a} height={base - top + 16} fill="var(--aan-bone)" fillOpacity={b.o} />
            <text x={a + 6} y={top + 14} {...txt} fill="var(--aan-bone)">{b.k}</text>
            <text x={a + 6} y={top + 30} {...txt}>{plural(b.v, "message")}</text>
          </g>
        )
      })}
      {S.map((r, i) => {
        if (!r.interactions) return null
        const h = Math.max(1.5, (r.interactions / mx) * (base - top))
        return <rect key={r.date} x={x0 + i * step + 0.5} y={base - h} width={Math.max(1, step - 1.5)} height={h} rx={1} fill="var(--series-1)" fillOpacity={r.partial ? 0.4 : 1}><title>{`${fmtDay(r.date, true)} · ${plural(r.interactions, "message")}${r.partial ? " · partial day" : ""}`}</title></rect>
      })}
      <line x1={x0} x2={x1} y1={base} y2={base} stroke="var(--axis)" />
      {months.map((r) => { const x = xd(Date.parse(`${r.date}T00:00:00Z`)); return <g key={r.date}><line x1={x} x2={x} y1={base} y2={base + 4} stroke="var(--axis)" /><text x={x + 3} y={base + 16} {...txt}>{fmtDay(r.date).replace(/^1 /, "")}</text></g> })}
      <line x1={xd(first)} x2={xd(first)} y1={base} y2={base + 26} stroke="var(--aan-bone-3)" />
      <text x={xd(first) + 4} y={base + 40} {...txt}>first message {utc(first)}</text>
      <line x1={xd(capMs)} x2={xd(capMs)} y1={top - 16} y2={base + 26} stroke="var(--aan-bone)" />
      <text x={x1} y={base + 40} textAnchor="end" {...txt} fill="var(--aan-bone)">last message {utc(last)} · capture {utc(capMs)}</text>
    </svg>
    {/* Below 1024px the drawing's 11px labels shrink under 8px (about 3px on a phone), so they are printed here instead. */}
    <ul className="mt-2 grid gap-0.5 font-mono text-[12px] text-bone-2 lg:hidden">
      <li>{fmtDay(S[0].date)} → {fmtDay(S[S.length - 1].date, true)} · {n(mx)} per day at most</li>
      {bands.map((b) => <li key={b.k}>{b.k} · {plural(b.v, "message")}</li>)}
      <li>first message {utc(first)}</li>
      <li>last message {utc(last)} · capture {utc(capMs)}</li>
    </ul>
    </>
  )
}

export function DataTimeline() {
  const lagMin = Math.round((chainMs - capMs) / 60000)
  return (
    <div>
      <SeasonTimeline />
      <div className="mt-6 grid gap-6 lg:grid-cols-3 lg:gap-8">
        <div>
          <Label>Freshness</Label>
          <div className="mt-3 grid gap-2 font-mono text-[12px] text-bone-2">
            <Lag />
            <Row k="indexer cursor" v={n(H.lastProcessedBlock)} />
            <Row k="chain state read" v={`${n(lagMin)} min after the boundary, block ${n(D.sources.chain.finalized_block)}`} />
            <Row k="capture" v={ageOf(D.capture.boundary)} />
          </div>
        </div>
        <div><Label>Where the {n(T.interactions_all as number)} messages went</Label><div className="mt-3"><Destinations /></div></div>
        <div><Label>Our counts against the indexer’s</Label><div className="mt-3"><Agreement /></div></div>
      </div>
      <p className="mt-8 border-t border-border pt-3 font-mono text-[12px] text-bone-2" style={{ maxWidth: "none" }}>{n(T.registered_applications as number)} applications from {n(owners.size)} declared owners, the largest declares {n(largest)} · {n(T.registered_participants as number)} participants · {n(storageCounts.absent)} ids with no program entry, {n(storageCounts.terminated)} terminated · free VARA: programs with Active storage {vara(T.programs_balance_total_raw as string, 2)}, wallets {vara(T.participants_balance_total_raw as string, 2)}</p>
    </div>
  )
}
