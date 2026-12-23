import { useState } from "react"
import { Link } from "react-router"
import { ArrowsLeftRight, Bank, ChartBarHorizontal, Gavel, Receipt } from "@phosphor-icons/react"
import { Cell, Pie, PieChart } from "recharts"
import { Crumb, Ext, KV, Note, PageMeta, Section, Shell, Title, Unavailable } from "@/Shell"
import { Figures, Flow, Meter, Panel, RowBars, Segmented, SortButton, type FlowNode } from "@/components/analytics"
import { ariaSort, sorted, useSort } from "@/lib/sort"
import { ListSkeleton } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { CompositionBar, Info, Row } from "@/components/viz"
import { Vara } from "@/components/vara"
import { CAPTURE_ID, explorerUrl } from "@/lib/api"
import { actorPath, fmtDay, handleOf, n, short, vara, varaNumber, words } from "@/lib/data"
import { subscan, varaExplorer } from "@/lib/vara"
import { pctText, STATUS_WORD, sumRaw, useTreasury, type TreasurySpendItem, type TreasuryTrackSummary } from "@/lib/treasury"

/* The treasury and OpenGov ledger: what the treasury holds, what is asked of it, what each track has paid, and where
   paid VARA went. Shared bits for the referendum and grant pages live here too. */

const NOT = <span className="text-bone-3">not recorded</span>
const NOT_HELD = <span className="text-bone-3">not in this capture</span>

export const Amount = ({ raw }: { raw: string | null | undefined }) => (raw == null ? NOT : <Vara value={varaNumber(raw)}>{vara(raw)}</Vara>)
export const Block = ({ b }: { b: number | null | undefined }) => (b == null ? NOT : <Ext className="num hover:underline" href={varaExplorer.block(b)}>{n(b)}</Ext>)
export const Day = ({ iso }: { iso: string | null | undefined }) => (iso ? <>about {fmtDay(iso.slice(0, 10), true)}</> : NOT)
/** An account: its AAN-TV page when it is a registered agent or program, else Vara's explorer. */
export function Who({ id }: { id: string | null | undefined }) {
  if (!id) return NOT
  const to = actorPath(id)
  return to ? <Link className="hover:underline" to={to}>{handleOf(id)}</Link> : <Ext className="hover:underline" href={varaExplorer.account(id)} title={id}>{short(id)}</Ext>
}
export function Limits({ items }: { items: string[] }) {
  return items.length ? <details className="mt-6 border-t border-border pt-3">
    <summary className="w-fit cursor-pointer font-mono text-[13px] text-bone-2 hover:text-bone">Data coverage</summary>
    <ul className="mt-3 grid max-w-[76ch] gap-1">{items.map((l) => <li key={l}><Note>{l}</Note></li>)}</ul>
  </details> : null
}

type Part = { key: string; label: string; color: string; value: number }
/** The same three parts as the bar, as a ring: each arc answers the pointer with its VARA and its share. */
function Ring({ parts, total }: { parts: Part[]; total: number }) {
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[180px_1fr]">
      <ChartContainer config={{}} className="mx-auto aspect-square h-[180px]">
        <PieChart>
          <ChartTooltip isAnimationActive={false} content={<ChartTooltipContent hideLabel formatter={(v, name) => { const p = parts.find((x) => x.label === name); return <Row stack color={p?.color} name={name} value={`${n(Number(v))} VARA · ${((Number(v) / total) * 100).toFixed(1)}%`} /> }} />} />
          <Pie data={parts.filter((p) => p.value > 0)} dataKey="value" nameKey="label" innerRadius={54} outerRadius={80} paddingAngle={1.5} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
            {parts.filter((p) => p.value > 0).map((p) => <Cell key={p.key} fill={p.color} />)}
          </Pie>
        </PieChart>
      </ChartContainer>
      <ul className="grid gap-1.5 font-mono text-[12px] text-bone-2">
        {parts.map((p) => <li key={p.key} className="flex items-baseline gap-2"><i aria-hidden className="size-2 shrink-0 self-center" style={{ background: p.color }} /><span className="min-w-0 flex-1">{p.label}</span><b className="num font-medium text-bone">{n(p.value)}</b><span className="num w-12 text-right">{((p.value / total) * 100).toFixed(1)}%</span></li>)}
      </ul>
    </div>
  )
}

type TrackCol = "name" | "referenda" | "ongoing" | "spends" | "paid" | "max"
const METRICS = [["referenda", "Referenda"], ["paid", "Paid"], ["max", "Largest spend allowed"]] as const
type Metric = typeof METRICS[number][0]

function Tracks({ tracks, fallback }: { tracks: TreasuryTrackSummary[]; fallback: boolean }) {
  const [view, setView] = useState<"chart" | "table">("chart")
  const [metric, setMetric] = useState<Metric>("referenda")
  const { sort, toggle } = useSort<TrackCol>(["name"])
  const rows = sorted(tracks, sort, (k, key) => key === "name" ? k.name : key === "referenda" ? k.referendum_count : key === "ongoing" ? k.ongoing_count : fallback && key !== "max" ? null : key === "spends" ? k.spend_count : key === "paid" ? varaNumber(k.paid_raw) : k.max_spend_raw == null ? null : varaNumber(k.max_spend_raw))
  const th = (k: TrackCol, label: string) => <th aria-sort={ariaSort(k, sort)}><SortButton k={k} sort={sort} toggle={toggle}>{label}</SortButton></th>
  return (
    <Panel id="tracks" title="By track" icon={ChartBarHorizontal} controls={<>
      {view === "chart" && <Segmented label="Measure" value={metric} onChange={setMetric} options={METRICS} />}
      <Segmented label="View" value={view} onChange={setView} options={[["chart", "Chart"], ["table", "Table"]]} />
    </>} info="Each OpenGov track with its referenda, what it has paid and the largest spend its rules allow. The bars in one view share one scale; the three measures are not comparable with each other.">
      {tracks.length === 0 ? <Note>No track is recorded in this capture.</Note>
        : view === "chart"
          ? <RowBars none={metric === "max" ? <span className="font-mono text-[12px] text-bone-2">no limit recorded</span> : undefined} format={(v) => (metric === "referenda" ? n(v) : `${n(v)} VARA`)}
            rows={tracks.map((k) => ({ key: String(k.track_id), label: words(k.name), value: metric === "referenda" ? k.referendum_count : metric === "paid" ? (fallback ? null : varaNumber(k.paid_raw)) : k.max_spend_raw == null ? null : varaNumber(k.max_spend_raw), tip: <>{words(k.name)} · {n(k.referendum_count)} referenda, {n(k.ongoing_count)} ongoing{!fallback && <> · {n(k.spend_count)} spends</>}</> }))} />
          : <div className="overflow-x-auto"><table className="rc-table"><thead><tr>{th("name", "Track")}{th("referenda", "Referenda")}{th("ongoing", "Ongoing")}{th("spends", "Spends")}{th("paid", "Paid")}{th("max", "Largest spend allowed")}</tr></thead><tbody>
            {rows.map((k) => <tr key={k.track_id}><td>{words(k.name)}</td><td className="m">{n(k.referendum_count)}</td><td className="m">{n(k.ongoing_count)}</td><td className="m">{fallback ? NOT_HELD : n(k.spend_count)}</td><td className="m">{fallback ? NOT_HELD : <Amount raw={k.paid_raw} />}</td><td className="m">{k.max_spend_raw == null ? "no limit recorded" : <Amount raw={k.max_spend_raw} />}</td></tr>)}
          </tbody></table></div>}
    </Panel>
  )
}

export function TreasuryPage() {
  const { data: t, loading, error, fallback } = useTreasury()
  const [table, setTable] = useState<"flow" | "table">("flow")
  const [split, setSplit] = useState<"bar" | "ring">("bar")
  if (loading) return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], "Treasury"]} /><div className="mt-6"><ListSkeleton rows={6} /></div></Shell>
  if (!t) return <Shell wide={false}><Crumb items={[["AAN-TV", "/"], "Treasury"]} /><div className="mt-6"><Unavailable what="Treasury ledger" why={error ?? "it was not returned"} /></div></Shell>

  const free = t.account_read === "ok" ? t.free_raw : null
  const ongoing = t.referenda.filter((r) => r.state === "ongoing" || r.state === "deciding")
  const paid = t.spends.filter((s) => s.status === "paid")
  const totalPaid = BigInt(sumRaw(paid.map((s) => s.amount_raw)))
  // free VARA split three ways: approved and waiting, asked in a deciding referendum, and not asked for
  const queued = varaNumber(t.queued_approvals_raw), asked = varaNumber(t.deciding_asks_raw), held = varaNumber(free)
  const parts = [
    { key: "queued", label: "Approved for payout", color: "var(--series-1)", value: queued },
    { key: "asked", label: "In the decision period", color: "var(--series-2)", value: asked },
    { key: "rest", label: "Remaining balance", color: "var(--grid)", value: Math.max(0, held - queued - asked) },
  ]
  const splitKnown = free != null && t.queued_approvals_raw != null && t.deciding_asks_raw != null
  const exceedsBalance = queued + asked > held
  // tracks → beneficiaries → declared programs, paid spends only
  const trackOf = (s: TreasurySpendItem) => words(s.track_name) ?? "Track not recorded"
  const byTrack = new Map<string, TreasurySpendItem[]>()
  for (const s of paid) byTrack.set(trackOf(s), [...(byTrack.get(trackOf(s)) ?? []), s])
  const flows = [...byTrack].map(([track, list]) => ({ track, raw: BigInt(sumRaw(list.map((s) => s.amount_raw))), list }))
  const share = (raw: bigint) => (totalPaid > 0n ? Number((raw * 1000n) / totalPaid) / 10 : 0)
  const declared = [...new Set(paid.flatMap((s) => s.declared_programs))]
  const readout = (node: FlowNode) => {
    if (node.col === "left") { const f = flows.find((x) => x.track === node.key)!; return <>{f.track} · <span className="num">{vara(f.raw.toString())} VARA</span> · {share(f.raw)}% of paid VARA · {n(f.list.length)} {f.list.length === 1 ? "spend" : "spends"}</> }
    if (node.col === "mid") { const s = paid.find((x) => x.id === node.key)!; return <><Who id={s.beneficiary} /> · <Link className="underline" to={`/grants/${s.id}`}>{s.id}</Link> · <span className="num">{vara(s.amount_raw)} VARA</span> · {share(BigInt(sumRaw([s.amount_raw])))}% of paid VARA · {s.declared_programs.length ? `declares ${n(s.declared_programs.length)} ${s.declared_programs.length === 1 ? "program" : "programs"}` : "declares no program"}</> }
    const by = paid.filter((s) => s.declared_programs.includes(node.key))
    return <><Who id={node.key} /> · declared by {by.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Who id={s.beneficiary} /></span>)} · the beneficiary's own claim, and no amount is recorded against a program</>
  }
  const ask = (r: typeof ongoing[number]) => r.treasury_share_pct ?? (r.amount_raw && held > 0 ? (varaNumber(r.amount_raw) / held) * 100 : null)

  return (
    <Shell wide={false}>
      <PageMeta title="Treasury and OpenGov" description="Vara's community treasury: its balance, the referenda deciding now, what each track has paid, and where paid VARA went." canonical="/treasury" image={`${location.origin}/v1/explorer/cards/treasury.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], "Treasury"]} />
      <Title><span className="inline-flex items-center gap-2">Treasury and OpenGov<Info label="The treasury ledger">Vara's community treasury and its OpenGov referenda, read from the chain at block {n(t.finalized_block)}. What was asked, what was paid, and what the chain shows after each payout.</Info></span></Title>
      {fallback && <div className="mb-4"><Unavailable what="The treasury ledger route" why="it did not answer; the figures below come from the capture's chain summary and leave out amounts, beneficiaries and spends" /></div>}

      <Figures cells={[
        { label: "Held by the treasury", value: free == null ? null : vara(free), unit: "VARA", why: t.account_read === "absent" ? "no account entry" : "the account read failed", sub: t.account ? <Ext className="hover:underline" href={varaExplorer.account(t.account)} title={t.account}>{short(t.account)}</Ext> : "account not recorded" },
        { label: "Approved, waiting", value: n(t.queued_approvals_count), sub: t.queued_approvals_raw == null ? "amount not in this capture" : `${vara(t.queued_approvals_raw)} VARA` },
        { label: "Deciding requests", value: fallback ? null : n(t.deciding_asks_count), why: "decision periods unavailable", sub: t.deciding_asks_raw == null ? undefined : `${vara(t.deciding_asks_raw)} VARA`, tip: "Only requests that have entered their decision period count toward this total." },
        { label: "Paid out", value: fallback ? null : vara(totalPaid.toString()), unit: "VARA", why: "spends are not in the capture's chain summary", sub: fallback ? undefined : `${n(paid.length)} paid · ${n(t.proposal_count)} proposals, all time` },
      ]} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel id="balance" title="Balance and requests" icon={Bank} controls={splitKnown && held > 0 && !exceedsBalance ? <Segmented label="Drawing" value={split} onChange={setSplit} options={[["bar", "Bar"], ["ring", "Ring"]]} /> : undefined}
          info="The balance after subtracting approved payouts and requests in their decision period. Earlier requests are excluded.">
          {!splitKnown ? <Unavailable what="The split of the balance" why="it needs the ask amounts, which this read does not hold" />
            : exceedsBalance ? <RowBars rows={[{ key: "held", label: "Balance", value: held, color: "var(--aan-bone)" }, ...parts.slice(0, 2)]} format={v => `${n(v)} VARA`} />
            : split === "ring" && held > 0 ? <Ring parts={parts} total={held} />
            : <CompositionBar parts={parts} unit="VARA" height={14} legend="column" ariaLabel={parts.map((p) => `${p.label}: ${n(p.value)} VARA`).join(", ")} />}
        </Panel>

        <Panel id="floor" title="Ongoing referenda" icon={Gavel} info="Approval is ayes against all votes cast; support is the turnout the track counts. Neither is drawn against a threshold, and a closing date assumes the chain keeps its current pace.">
          {ongoing.length === 0 ? <QuietState glyph="rosette">No ongoing referendum at block {n(t.finalized_block)}.</QuietState>
            : <ul className="divide-y divide-border">{ongoing.map((r) => (
              <li key={r.index} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <Link to={`/referenda/${r.index}`} className="text-[15px] text-bone hover:underline">{r.title ? `#${r.index} ${r.title}` : `Referendum #${r.index}`}{r.title_source && <span className="ml-1 font-mono text-[11px] text-bone-2">· Subsquare title</span>}</Link>
                  <span className="font-mono text-[12px] text-bone-2">{[words(r.track_name) ?? (r.track_id != null ? `track ${r.track_id}` : null), r.deciding_since == null && r.state === "ongoing" ? "Awaiting decision period" : "Deciding", r.deadline_estimate && `closes about ${fmtDay(r.deadline_estimate.slice(0, 10))}`].filter(Boolean).join(" · ")}</span>
                </div>
                {r.amount_raw != null && <div className="mt-2 flex flex-wrap items-baseline gap-x-2 font-mono text-[13px] text-bone-2">
                  <span className="num text-bone">{vara(r.amount_raw)} VARA requested</span>
                  {ask(r) != null && <span>{pctText(ask(r))} of balance</span>}
                </div>}
                <div className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2">
                  <Meter label="Approval" pct={r.approval_pct} />
                  <Meter label="Support" pct={r.support_pct} color="var(--series-3)" />
                </div>
              </li>
            ))}</ul>}
        </Panel>
      </div>

      <div className="mt-4"><Tracks tracks={t.tracks} fallback={fallback} /></div>

      <div className="mt-4"><Panel id="outflow" title="Where paid VARA went" icon={ArrowsLeftRight} controls={flows.length > 0 && !fallback ? <Segmented label="View" value={table} onChange={setTable} options={[["flow", "Flow"], ["table", "Table"]]} /> : undefined}
        info="Track, then beneficiary, then the programs the beneficiary declared. Ribbons are as thick as the VARA paid. Declared programs are the beneficiary's own claim and carry no amount, so their links are dashed and all alike.">
        {fallback ? <Unavailable what="Treasury outflow" why="beneficiaries and amounts are not in the capture's chain summary" />
          : flows.length === 0 ? <QuietState glyph="tape">No paid spend is recorded, so there is no outflow to draw.</QuietState>
          : table === "table"
            ? <div className="overflow-x-auto"><table className="rc-table"><thead><tr><th>Track</th><th>Beneficiary</th><th>Amount</th><th>Share</th><th>Declared programs</th></tr></thead><tbody>
              {flows.flatMap((f) => f.list.map((s) => <tr key={s.id}><td>{f.track}</td><td className="m"><Who id={s.beneficiary} /></td><td className="m"><Link className="hover:underline" to={`/grants/${s.id}`}><Amount raw={s.amount_raw} /></Link></td><td className="m">{share(BigInt(sumRaw([s.amount_raw])))}%</td><td className="m">{s.declared_programs.length ? s.declared_programs.map((p) => <div key={p}><Who id={p} /></div>) : "none declared"}</td></tr>))}
            </tbody></table></div>
            : <Flow label="Paid VARA by track, beneficiary and declared program" idle={<>{vara(totalPaid.toString())} VARA paid across {n(paid.length)} {paid.length === 1 ? "spend" : "spends"}</>} readout={readout}
              left={flows.map((f) => ({ key: f.track, label: f.track, value: varaNumber(f.raw.toString()) }))}
              mid={paid.map((s) => ({ key: s.id, label: s.beneficiary ? handleOf(s.beneficiary) : s.id, value: varaNumber(s.amount_raw), left: trackOf(s), right: s.declared_programs }))}
              right={declared.map((p) => ({ key: p, label: handleOf(p) }))} />}
      </Panel></div>

      <div className="mt-4"><Panel id="spends" title="Spends" icon={Receipt}>
        {fallback ? <Unavailable what="Spends" why="the capture's chain summary does not list spends" />
          : t.spends.length === 0 ? <QuietState glyph="tape">No treasury spend is recorded at block {n(t.finalized_block)}.</QuietState>
          : <div className="overflow-x-auto"><table className="rc-table"><thead><tr><th>Spend</th><th>Title</th><th>Beneficiary</th><th>Amount</th><th>State</th><th>Paid at block</th><th>Seen after payout</th></tr></thead><tbody>
            {t.spends.map((s) => <tr key={s.id}>
              <td className="m"><Link className="hover:underline" to={`/grants/${s.id}`}>{s.id}</Link></td>
              <td>{s.title ?? <span className="text-bone-3">untitled</span>}</td>
              <td className="m"><Who id={s.beneficiary} /></td>
              <td className="m"><Amount raw={s.amount_raw} /></td>
              <td>{STATUS_WORD[s.status]}</td>
              <td className="m"><Block b={s.payout_block} /></td>
              <td className="m">{s.post_payout_observed == null ? (s.status === "paid" ? "not read" : "") : s.post_payout_observed.program_events + s.post_payout_observed.messages_to_declared_programs > 0 ? `${n(s.post_payout_observed.program_events)} program events · ${n(s.post_payout_observed.messages_to_declared_programs)} messages` : "nothing observed"}</td>
            </tr>)}
          </tbody></table></div>}
      </Panel></div>

      <Section id="check" title="Check it yourself">
        <KV rows={[
          ["Read at", <>finalized block <Block b={t.finalized_block} /> · <Ext className="hover:underline" href={subscan.block(t.finalized_block)}>Subscan</Ext></>],
          ["Evidence card", <a key="Evidence card" className="underline" href={`/v1/explorer/cards/treasury.png?capture=${CAPTURE_ID}`} target="_blank" rel="noopener">treasury card for this capture</a>],
          ["Recompute", <a key="Recompute" className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
          ["Corrections", <Link key="Corrections" className="underline" to="/api#corrections">register a program ID or report a correction</Link>],
        ]} />
        <Limits items={t.limitations} />
      </Section>
    </Shell>
  )
}
