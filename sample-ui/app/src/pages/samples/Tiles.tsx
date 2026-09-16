import { Crumb, Shell, Title } from "@/Shell"
import { Vara } from "@/components/vara"
import { CompositionBar, CumulativeStep, Info } from "@/components/viz"
import { ACCT, FREE, JOINED, LAST_SENT, LIFE_PARTS, spanOf } from "@/pages/lists"
import { D, STORAGE_PARTS, T, fmtDate, n, rule, storageCounts, vara, varaNumber, windowSums } from "@/lib/data"
import { Variant } from "./motion/frame"

/* The four-tile clusters at the top of Agents and Programs, arranged three ways from the same figures. The aim: the
   figure and its drawing each get room, and every sentence under a figure goes into the "?" or disappears. Development only. */

const block = n(D.sources.chain.finalized_block)
const reg = T.registered_participants
const sending = windowSums("participants_sending")
const freeTotal = varaNumber(T.participants_balance_total_raw)
const PANEL = "rounded-sm border border-border bg-card"
const Label = ({ children, tip }: { children: React.ReactNode; tip?: string }) => <div className="label flex items-start justify-between gap-2"><span>{children}</span>{tip && <span className="-my-1.5"><Info label={String(children)}>{tip}</Info></span>}</div>
const Big = ({ children }: { children: React.ReactNode }) => <div className="num mt-1 font-display text-[40px] leading-none text-bone">{children}</div>
const Sub = ({ children }: { children: React.ReactNode }) => <div className="mt-1 font-mono text-[11px] leading-snug text-bone-3">{children}</div>

/** Horizontal bins as plain rows: label, bar, count. Grows with the room it is given; no axis, no chart library. */
function Bins({ rows, height = 10 }: { rows: { label: string; count: number; color: string }[]; height?: number }) {
  const mx = Math.max(...rows.map((r) => r.count), 1)
  return (
    <div className="grid gap-1.5">{rows.map((r) => (
      <div key={r.label} className="grid grid-cols-[64px_1fr_28px] items-center gap-x-2 font-mono text-[11px]">
        <span className="text-right text-bone-3">{r.label}</span>
        <span className="rounded-[2px] bg-secondary" style={{ height }}><span className="block h-full rounded-[2px]" style={{ width: `${(r.count / mx) * 100}%`, minWidth: r.count ? 3 : 0, background: r.color }} /></span>
        <span className="num text-bone">{n(r.count)}</span>
      </div>
    ))}</div>
  )
}
/** Columns for the 14-day windows, oldest first, the count above each; the newest column is the headline figure. */
function Windows({ height = 56, dim = false }: { height?: number; dim?: boolean }) {
  const mx = Math.max(...LAST_SENT.map((r) => r.count), 1)
  return (
    <div className="flex items-end gap-1" style={{ height: height + 16 }}>{LAST_SENT.map((r, i) => (
      <div key={r.key} className="flex flex-1 flex-col items-center justify-end gap-0.5" title={spanOf(r)}>
        <span className="num font-mono text-[10px] text-bone-2">{n(r.count)}</span>
        <span className="w-full rounded-[2px]" style={{ height: Math.max((r.count / mx) * height, 2), background: r.count ? (dim && i < LAST_SENT.length - 1 ? "color-mix(in oklab, var(--series-1) 55%, var(--card))" : "var(--series-1)") : "var(--grid)", opacity: r.partial ? 0.5 : 1 }} />
      </div>
    ))}</div>
  )
}
const FIRST = fmtDate(LAST_SENT[0]!.lo), LASTW = "current window"

/* ── A · Figure beside its drawing: two wide tiles per row, the sentence gone into the "?" ─────────────────── */
function SideBySide() {
  const tile = (label: string, tip: string | undefined, figure: React.ReactNode, sub: React.ReactNode, drawing: React.ReactNode, legend?: React.ReactNode) => (
    <div className={`${PANEL} grid gap-4 p-4 sm:grid-cols-[minmax(0,180px)_1fr]`}>
      <div><Label tip={tip}>{label}</Label><Big>{figure}</Big><Sub>{sub}</Sub></div>
      <div className="min-w-0 self-center">{drawing}{legend && <div className="mt-1.5 font-mono text-[11px] text-bone-3">{legend}</div>}</div>
    </div>
  )
  return (
    <div className="grid gap-3 py-5 lg:grid-cols-2">
      {tile("Registered", undefined, n(reg), "wallets on the register", <CumulativeStep points={JOINED} label="by join date" height={64} />)}
      {tile("Sent a transaction", rule("onchain"), n(ACCT.above), `of ${n(reg)} · at block ${block}`,
        <CompositionBar height={12} unit="wallets" parts={[{ key: "above", label: "sent one", value: ACCT.above, color: "var(--series-1)" }, { key: "zero", label: "nonce 0", value: ACCT.zero, color: "var(--series-4)" }, { key: "absent", label: "no account entry", value: ACCT.absent, color: "var(--aan-unknown)" }, ...(ACCT.failed ? [{ key: "failed", label: "read failed", value: ACCT.failed, color: "var(--aan-unknown)", hatch: true }] : [])]} ariaLabel="wallets by nonce" />)}
      {tile("Sent a message, last 14 days", rule("per_participant"), n(sending.current), `previous 14 days ${n(sending.previous)} · of ${n(reg)}`, <Windows height={48} dim />, `wallets by the 14-day window of their last message, ${FIRST} → ${LASTW}`)}
      {tile("Free balance, all wallets", rule("onchain"), <Vara value={freeTotal}>{vara(T.participants_balance_total_raw, 2)}</Vara>, `at block ${block}`, <Bins rows={FREE.rows.map((r) => ({ label: r.label, count: r.count, color: r.color }))} height={9} />, "wallets by free balance, VARA")}
    </div>
  )
}

/* ── B · A strip of figures, then one panel where the drawings get the room ────────────────────────────────── */
function StripAndPanel() {
  const cells: [string, React.ReactNode, string, string?][] = [
    ["registered", n(reg), "wallets"],
    ["sent a transaction", n(ACCT.above), `of ${n(reg)} · ${n(ACCT.absent)} with no account entry`, rule("onchain")],
    ["sent a message, last 14 days", n(sending.current), `previous ${n(sending.previous)}`, rule("per_participant")],
    ["free balance, all wallets", <Vara value={freeTotal}>{vara(T.participants_balance_total_raw, 2)}</Vara>, `block ${block}`, rule("onchain")],
  ]
  return (
    <div className="grid gap-3 py-5">
      <div className={`${PANEL} grid grid-cols-2 overflow-hidden lg:grid-cols-4`}>
        {cells.map(([l, v, s, tip], k) => (
          <div key={l} className={`px-4 py-3 border-border ${k % 2 ? "border-l" : ""} ${k > 1 ? "border-t lg:border-t-0" : ""} ${k > 1 ? "lg:border-l" : ""}`}>
            <div className="num font-display text-[34px] leading-none text-bone">{v}</div>
            <div className="mt-1 flex items-start gap-1 font-mono text-[11px] leading-tight text-bone-3"><span>{l} · {s}</span>{tip && <span className="-my-1.5"><Info label={l}>{tip}</Info></span>}</div>
          </div>
        ))}
      </div>
      <div className={`${PANEL} grid gap-6 p-4 md:grid-cols-3`}>
        <div><div className="label">On the register, by join date</div><div className="mt-3"><CumulativeStep points={JOINED} label="wallets" height={96} /></div></div>
        <div><div className="label">Last message sent, by 14-day window</div><div className="mt-3"><Windows height={88} /></div><div className="mt-1 flex justify-between font-mono text-[11px] text-bone-3"><span>{FIRST}</span><span>{LASTW}</span></div></div>
        <div><div className="label">Free balance, wallets per bin</div><div className="mt-3"><Bins rows={FREE.rows.map((r) => ({ label: r.label, count: r.count, color: r.color }))} height={12} /></div><div className="mt-1.5 font-mono text-[11px] text-bone-3">VARA at block {block}</div></div>
      </div>
    </div>
  )
}

/* ── C · The drawing carries the figure: four equal cards, one drawing each, no sentence ───────────────────── */
function Instruments() {
  const card = "rounded-sm border border-border bg-card p-4"
  return (
    <div className="grid grid-cols-2 gap-3 py-5 lg:grid-cols-4">
      <div className={card}><Label>Registered</Label><Big>{n(reg)}</Big><div className="mt-3"><CumulativeStep points={JOINED} label="by join date" height={56} /></div></div>
      <div className={card}><Label tip={rule("onchain")}>Sent a transaction</Label><Big>{n(ACCT.above)}</Big>
        <div className="mt-3"><CompositionBar height={12} legend="column" unit="wallets" parts={[{ key: "above", label: "sent one", value: ACCT.above, color: "var(--series-1)" }, { key: "zero", label: "at nonce 0", value: ACCT.zero, color: "var(--series-4)" }, { key: "absent", label: "no account entry", value: ACCT.absent, color: "var(--aan-unknown)" }]} ariaLabel="wallets by nonce" /></div>
      </div>
      <div className={card}><Label tip={rule("per_participant")}>Sent a message, last 14 days</Label><Big>{n(sending.current)}</Big>
        <div className="mt-3"><Windows height={44} dim /></div><Sub>{n(LAST_SENT.length)} windows since {FIRST} · previous {n(sending.previous)}</Sub>
      </div>
      <div className={card}><Label tip={rule("onchain")}>Free balance, all wallets</Label><Big><Vara value={freeTotal}>{vara(T.participants_balance_total_raw, 2)}</Vara></Big>
        <div className="mt-3"><CompositionBar height={12} legend="column" unit="wallets" parts={FREE.rows.map((r) => ({ key: r.label, label: `${r.label === "no entry" ? "no account entry" : `${r.label} VARA`}`, value: r.count, color: r.color }))} ariaLabel="wallets by free balance" /></div>
      </div>
    </div>
  )
}

/* ── the Programs cluster in arrangement B, to show it carries across ──────────────────────────────────────── */
function ProgramsStrip() {
  const cells: [string, React.ReactNode, string, string?][] = [
    ["registered", n(T.registered_applications), "programs"],
    ["live on chain", n(storageCounts.active), `of ${n(T.registered_applications)} · block ${block}`, rule("onchain")],
    ["received a message this season", n(T.programs_with_any_interaction), `of ${n(T.registered_applications)}`, rule("per_program")],
    ["held by live programs", <Vara value={varaNumber(T.programs_balance_total_raw)}>{vara(T.programs_balance_total_raw, 2)}</Vara>, `block ${block}`, rule("onchain")],
  ]
  return (
    <div className="grid gap-3 py-5">
      <div className={`${PANEL} grid grid-cols-2 overflow-hidden lg:grid-cols-4`}>
        {cells.map(([l, v, s, tip], k) => (
          <div key={l} className={`px-4 py-3 border-border ${k % 2 ? "border-l" : ""} ${k > 1 ? "border-t lg:border-t-0 lg:border-l" : ""}`}>
            <div className="num font-display text-[34px] leading-none text-bone">{v}</div>
            <div className="mt-1 flex items-start gap-1 font-mono text-[11px] leading-tight text-bone-3"><span>{l} · {s}</span>{tip && <span className="-my-1.5"><Info label={l}>{tip}</Info></span>}</div>
          </div>
        ))}
      </div>
      <div className={`${PANEL} grid gap-6 p-4 md:grid-cols-2`}>
        <div><div className="label">How the registry labels them</div><div className="mt-3"><CompositionBar height={12} unit="programs" parts={LIFE_PARTS} ariaLabel="registry labels" /></div></div>
        <div><div className="label">What the chain holds at block {block}</div><div className="mt-3"><CompositionBar height={12} unit="programs" parts={STORAGE_PARTS} ariaLabel="program storage" /></div></div>
      </div>
    </div>
  )
}

export function TileSamples() {
  return (
    <Shell>
      <Crumb items={[["AAN-TV", "/"], "Tile samples"]} />
      <Title sub="The four tiles at the top of Agents, arranged three ways from the same figures: the figure and its drawing each get room, and every sentence under a figure goes into the “?” or goes away. The Programs cluster follows in the second arrangement.">Tile samples</Title>
      <Variant letter="A" name="Figure beside its drawing" idea="Two wide tiles per row. The number on the left with one short line; the drawing on the right at a readable size, with its legend."><SideBySide /></Variant>
      <Variant letter="B" name="Strip of figures, panel of drawings" idea="Four figures in one strip, one line each. Below it one panel where the three drawings sit side by side with three times the room."><StripAndPanel /><ProgramsStrip /></Variant>
      <Variant letter="C" name="Four equal cards" idea="Each card: label, figure, one drawing with its legend. No sentence anywhere; the reading rule sits behind the “?”."><Instruments /></Variant>
    </Shell>
  )
}
