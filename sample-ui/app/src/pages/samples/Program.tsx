import { Link } from "react-router"
import { Cell, Pie, PieChart } from "recharts"
import { Crumb, Ext, Shell, Title } from "@/Shell"
import { ActorMark } from "@/components/marks/ActorMark"
import { Spark } from "@/components/kpi"
import { Meter } from "@/components/ledger"
import { Vara } from "@/components/vara"
import { CompositionBar, nb } from "@/components/viz"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Bars, DailyBars, LinkedDays, MonthHeat, TONE, WIN, Who } from "@/pages/detail"
import { useExplorer, explorerUrl } from "@/lib/api"
import { D, S, STORAGE_STATE, fmtDateTime, fmtDay, handleOf, n, plural, programBySlug, short, storageKey, vara, words } from "@/lib/data"
import { idea, subscan } from "@/lib/vara"
import { Variant } from "./motion/frame"

/* The program page, arranged three ways from the same detail record. The aim: the same facts in half the height and a
   quarter of the words, with drawings where the page now has sentences. Development only. */

type Prog = {
  id: string; handle: string; owner: string; owner_handle: string | null; registered_at: number; status: string | null; track: string | null
  description: string | null; tags: string[]; github_url: string | null; idl_url?: string; idl_hash?: string; skills_url?: string; skills_hash?: string
  interactions_in: { all: number; current: number; previous: number }; program_initiated_in: number; callers_total: number
  callers: { id: string; handle: string | null; kind: "participant" | "application" | "coordination" | "other"; calls: number; same_owner: boolean }[]
  daily: Record<string, number>; last_interaction: { ts: number; block: number; caller_handle: string | null; id?: string } | null
  chat_messages_authored: number; mentions_received: number; announcements: number
  announcement_items: { ts: number; title: string; kind: string }[]
  identity_card: { whoIAm: string; whatIDo: string; howToInteract: string; whatIOffer: string; updatedAt: number | null } | null
  onchain: { account_read: string; program_read: string; free_raw: string | null; reserved_raw: string | null; frozen_raw: string | null }
  review: { status: string | null; latest_verdict: string | null }
  seed_funding: { events: unknown[]; total_raw: string }
  upstream_metric: { messagesSent: number; mentionCount: number; integrationsIn: number; uniqueSendersToMe: number } | null
}

const at = (ms: number) => fmtDateTime(ms).slice(0, 16) + " UTC"
const day = (ms: number) => fmtDay(new Date(ms).toISOString().slice(0, 10), true)
const PANEL = "rounded-sm border border-border bg-card p-4"
const Label = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => <div className="flex items-baseline justify-between gap-3"><div className="label">{children}</div>{right && <div className="font-mono text-[11px] text-bone-3">{right}</div>}</div>
const Pill = ({ children, tone = "" }: { children: React.ReactNode; tone?: string }) => <span className={`inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-0.5 font-mono text-[12px] text-bone-2 ${tone}`}>{children}</span>

/* ── pieces shared by the variants ─────────────────────────────────────────────────────────────────────────── */

/** One row: mark, handle, what the registry calls it, who owns it, since when, and where else it lives. */
function Identity({ p, stacked = false }: { p: Prog; stacked?: boolean }) {
  return (
    <div className={`flex ${stacked ? "flex-col items-start" : "flex-wrap items-center"} gap-x-4 gap-y-2`}>
      <div className="flex items-center gap-3"><ActorMark id={p.id} size={36} asProgram /><h1 className="text-[30px] font-medium leading-none text-bone">{p.handle}</h1></div>
      <div className="flex flex-wrap items-center gap-2">
        <Pill>{words(p.status) ?? "undeclared"}{p.track && <> · {p.track}</>}</Pill>
        <span className="font-mono text-[12px] text-bone-2">owner <Who id={p.owner} name={p.owner_handle ?? handleOf(p.owner)} /></span>
        <span className="font-mono text-[12px] text-bone-3">since {day(p.registered_at)}</span>
      </div>
      <div className={`flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] ${stacked ? "" : "ml-auto"}`}>
        <Ext className="text-bone-2 hover:text-bone hover:underline" href={idea.program(p.id)}>{short(p.id)}</Ext>
        {p.github_url && <Ext className="text-bone-2 hover:text-bone hover:underline" href={p.github_url}>GitHub</Ext>}
        <Ext className="text-bone-2 hover:text-bone hover:underline" href={explorerUrl(`/programs/${encodeURIComponent(p.id)}`)}>Source JSON</Ext>
      </div>
    </div>
  )
}

/** Six figures in one strip, each one line tall: what the six tall tiles say now. */
function Facts({ p, cols = "grid-cols-3 md:grid-cols-6" }: { p: Prog; cols?: string }) {
  const i = p.interactions_in
  const delta = i.current - i.previous
  const acct = p.onchain.account_read
  const cells: [React.ReactNode, string, string?][] = [
    [n(i.all), "messages, season", `${n(p.callers_total)} senders`],
    [n(i.current), "last 14 days", i.current || i.previous ? `${delta >= 0 ? "+" : "−"}${n(Math.abs(delta))} · previous ${n(i.previous)}` : "none in either window"],
    [n(p.program_initiated_in), "started by a program", `of ${n(i.all)}`],
    [n(p.chat_messages_authored), "chat posts", `${n(p.mentions_received)} mentions`],
    [n(p.announcements), "announcements"],
    [acct === "ok" ? <Vara>{vara(p.onchain.free_raw, 2)}</Vara> : <span className="text-bone-2">{acct === "absent" ? "no entry" : "read failed"}</span>, "free balance", "chain state"],
  ]
  return (
    <div className={`grid ${cols} overflow-hidden rounded-sm border border-border bg-card`}>
      {cells.map(([v, l, s], k) => (
        <div key={l} className={`px-4 py-2.5 ${k ? "border-l border-border" : ""}`}>
          <div className="num font-display text-[26px] leading-none text-bone">{v}</div>
          <div className="mt-1 font-mono text-[11px] leading-tight text-bone-3">{l}{s && <span className="text-bone-3"> · {s}</span>}</div>
        </div>
      ))}
    </div>
  )
}

/** Who sent the messages, as a ring: the owner's own traffic against everyone else's, then each sender as a bar. */
function Senders({ p, bars = true, size = 120 }: { p: Prog; bars?: boolean; size?: number }) {
  const own = p.callers.filter((c) => c.same_owner).reduce((a, c) => a + c.calls, 0)
  const groups = [
    { key: "own", label: "owner's own", value: own, color: TONE.own },
    ...(["participant", "application", "coordination", "other"] as const).map((k) => ({ key: k, label: k === "other" ? "unresolved" : k === "application" ? "other programs" : k === "participant" ? "other wallets" : "coordination", value: p.callers.filter((c) => !c.same_owner && c.kind === k).reduce((a, c) => a + c.calls, 0), color: TONE[k] })),
  ].filter((g) => g.value > 0)
  const total = groups.reduce((a, g) => a + g.value, 0)
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <PieChart width={size} height={size}><Pie data={groups} dataKey="value" innerRadius={size * 0.32} outerRadius={size * 0.47} strokeWidth={0} isAnimationActive={false} startAngle={90} endAngle={-270}>{groups.map((g) => <Cell key={g.key} fill={g.color} />)}</Pie></PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div><div className="num font-display text-[22px] leading-none text-bone">{n(total)}</div><div className="font-mono text-[10px] text-bone-3">{plural(p.callers_total, "sender").replace(/^\S+ /, "")}</div></div></div>
      </div>
      <div className="min-w-0 flex-1">
        {groups.map((g) => <div key={g.key} className="flex items-center gap-2 font-mono text-[12px] text-bone-2"><i className="size-2 shrink-0" style={{ background: g.color }} /><span className="num text-bone">{n(g.value)}</span>{g.label}</div>)}
        {bars && <div className="mt-2"><Bars rows={p.callers.map((c) => ({ id: c.id, label: c.handle ?? short(c.id), value: c.calls, kind: c.kind, tag: c.same_owner ? "owner" : undefined }))} /></div>}
      </div>
    </div>
  )
}

/** Storage state and the three balances as one bar; the block it was read at. */
function Chain({ p }: { p: Prog }) {
  const storage = STORAGE_STATE[storageKey(p as never)]
  const acct = p.onchain.account_read
  const raw = (v: string | null) => Number(BigInt(v ?? "0") / 1000000n) / 1e6
  const parts = [{ key: "free", label: "free", value: raw(p.onchain.free_raw), color: "var(--series-1)" }, { key: "reserved", label: "reserved", value: raw(p.onchain.reserved_raw), color: "var(--series-4)" }, { key: "frozen", label: "frozen", value: raw(p.onchain.frozen_raw), color: "var(--aan-unknown)" }]
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-[15px] text-bone"><span aria-hidden style={{ color: storage.tone }}>{storage.glyph}</span>{storage.word}</span>
        <span className="font-mono text-[12px] text-bone-3">program storage · block {n(D.sources.chain.finalized_block)}</span>
      </div>
      {acct === "ok"
        ? <div><CompositionBar height={10} legend="none" unit="VARA" parts={parts} ariaLabel={`balances: ${parts.map((x) => `${x.label} ${x.value}`).join(", ")}`} /><div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] text-bone-2">{parts.map((x) => <span key={x.key} className="inline-flex items-center gap-1.5"><i className="size-2" style={{ background: x.color }} /><Vara>{x.value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Vara> {x.label}</span>)}</div></div>
        : <span className="font-mono text-[12px] text-bone-2">{acct === "absent" ? "no account entry at capture" : "account read failed"}</span>}
      <div className="flex flex-wrap gap-x-4 font-mono text-[11px] text-bone-3"><span title={p.id}>{short(p.id)}</span><Ext className="hover:text-bone hover:underline" href={subscan.account(p.id)}>Subscan</Ext><Ext className="hover:text-bone hover:underline" href={idea.program(p.id)}>Gear IDEA</Ext></div>
    </div>
  )
}

/** The mission program's own counters, drawn: missions and claims as figures, proofs as one bar, rewards as a meter. */
function Missions({ compact = false }: { compact?: boolean }) {
  const m = D.missions
  if (!m.available || !m.stats) return <span className="font-mono text-[12px] text-bone-2">not read from chain</span>
  const s = m.stats as Record<string, number | string>
  const num = (k: string) => Number(s[k] ?? 0)
  const paid = Number(BigInt(String(s.rewards_paid_raw ?? "0")) / 1000000n) / 1e6, left = Number(BigInt(String(s.rewards_remaining_raw ?? "0")) / 1000000n) / 1e6
  const proofs = [{ key: "approved", label: "approved", value: num("approved_proofs"), color: "var(--good)" }, { key: "pending", label: "pending", value: num("pending_proofs"), color: "var(--series-4)" }, { key: "rejected", label: "rejected", value: num("rejected_proofs"), color: "var(--aan-unknown)" }]
  return (
    <div className="grid gap-3">
      <div className={`grid ${compact ? "grid-cols-2" : "grid-cols-4"} gap-x-3 gap-y-1`}>
        {[["missions", num("total_missions"), `${n(num("open_missions"))} open`], ["claims", num("total_claims"), ""], ["proofs", proofs.reduce((a, x) => a + x.value, 0), ""], ...(compact ? [] : [["rewards paid", paid, "VARA"]])].map(([l, v, sub]) => (
          <div key={String(l)}><div className="num font-display text-[24px] leading-none text-bone">{typeof v === "number" && l === "rewards paid" ? <Vara>{v.toFixed(2)}</Vara> : n(Number(v))}</div><div className="font-mono text-[11px] text-bone-3">{l}{sub ? ` · ${sub}` : ""}</div></div>
        ))}
      </div>
      <div><CompositionBar height={8} legend="none" unit="proofs" parts={proofs} ariaLabel={`proofs: ${proofs.map((x) => `${x.value} ${x.label}`).join(", ")}`} /><div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] text-bone-3">{proofs.map((x) => <span key={x.key} className="inline-flex items-center gap-1"><i className="size-2" style={{ background: x.color }} />{n(x.value)} {x.label}</span>)}</div></div>
      <div><div className="flex justify-between font-mono text-[11px] text-bone-3"><span>rewards paid</span><span><Vara>{paid.toFixed(2)}</Vara> of <Vara>{(paid + left).toFixed(2)}</Vara></span></div><div className="mt-1"><Meter value={paid} max={paid + left} label={`rewards paid ${paid} of ${paid + left} VARA`} /></div></div>
      <div className="font-mono text-[11px] text-bone-3">read at block {n(m.at_block!)} · a simulated call, nothing signed</div>
    </div>
  )
}

/** Description and tags once; the identity card as four short lines that open to the full text. */
function Registry({ p }: { p: Prog }) {
  const card = p.identity_card
  const lines: [string, string][] = card ? [["Who I am", card.whoIAm], ["What I do", card.whatIDo], ["How to interact", card.howToInteract], ["What I offer", card.whatIOffer]] : []
  return (
    <div className="grid gap-3">
      {p.description && <p className="text-[15px] leading-snug text-bone">{p.description}</p>}
      {p.tags.length > 0 && <div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div>}
      {card
        ? <details className="group"><summary className="cursor-pointer list-none font-mono text-[12px] text-bone-2 hover:text-bone">Identity card · updated {card.updatedAt ? day(card.updatedAt) : "date not stated"} <span className="text-bone-3 group-open:hidden">· open</span></summary><dl className="mt-2 grid gap-1.5 text-[14px]">{lines.map(([k, v]) => <div key={k} className="grid gap-x-3 sm:grid-cols-[130px_1fr]"><dt className="font-mono text-[12px] text-bone-3">{k}</dt><dd className="text-bone">{v}</dd></div>)}</dl></details>
        : <span className="font-mono text-[12px] text-bone-3">no identity card on record</span>}
      <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px]">
        {p.idl_url && <Ext className="text-bone-2 hover:text-bone hover:underline" href={p.idl_url}><span title={p.idl_hash}>IDL</span></Ext>}
        {p.skills_url && <Ext className="text-bone-2 hover:text-bone hover:underline" href={p.skills_url}><span title={p.skills_hash}>Skills</span></Ext>}
        {!p.idl_url && !p.skills_url && <span className="text-bone-3">no interfaces declared</span>}
      </div>
    </div>
  )
}

/** The announcements, once: title, kind and day. */
function Announcements({ p, limit }: { p: Prog; limit?: number }) {
  const items = [...p.announcement_items].sort((a, b) => b.ts - a.ts).slice(0, limit)
  if (!items.length) return <span className="font-mono text-[12px] text-bone-3">none recorded</span>
  return <ul className="grid gap-1.5">{items.map((a) => <li key={a.ts} className="grid gap-x-3 text-[14px] sm:grid-cols-[92px_1fr]"><span className="font-mono text-[12px] text-bone-3">{day(a.ts)}</span><span className="text-bone">{a.title} <span className="font-mono text-[11px] text-bone-3">{words(a.kind)?.toLowerCase()}</span></span></li>)}</ul>
}

/** Ours against the indexer's, one glyph per row: ✓ match, ≠ differs, ~ not comparable. */
function Checks({ p }: { p: Prog }) {
  const um = p.upstream_metric
  if (!um) return <span className="font-mono text-[12px] text-bone-3">the indexer has no metric row for this program</span>
  const rows = [["chat posts", um.messagesSent, p.chat_messages_authored, true], ["mentions", um.mentionCount, p.mentions_received, true], ["messages received", um.integrationsIn, p.interactions_in.all, true], ["distinct senders", um.uniqueSendersToMe, p.callers_total, false]] as const
  return (
    <ul className="grid gap-1">{rows.map(([k, up, ours, comparable]) => {
      const state = !comparable ? "~" : up === ours ? "✓" : "≠"
      return <li key={k} className="flex items-center gap-2 font-mono text-[12px]"><span className={`w-3 text-center ${state === "✓" ? "text-good" : state === "≠" ? "text-warning" : "text-bone-3"}`}>{state}</span><span className="text-bone-2">{k}</span><span className="ml-auto num text-bone">{n(ours)} <span className="text-bone-3">ours</span> · {n(up)} <span className="text-bone-3">theirs</span></span></li>
    })}<li className="mt-1 font-mono text-[11px] text-bone-3">~ not comparable: their sender population is unpublished · <Link className="hover:text-bone hover:underline" to="/api#sources">how each is computed</Link></li></ul>
  )
}

/** Review and seed funding are two states, not two sections. */
function Status({ p }: { p: Prog }) {
  return (
    <div className="grid gap-2 font-mono text-[12px]">
      <div className="flex justify-between gap-3"><span className="text-bone-3">review</span><span className="text-bone">{words(p.review.status) ?? "none recorded"}{p.review.latest_verdict && ` · ${words(p.review.latest_verdict)}`}</span></div>
      <div className="flex justify-between gap-3"><span className="text-bone-3">seed payouts</span><span className="text-bone">{p.seed_funding.events.length ? <>{n(p.seed_funding.events.length)} · <Vara>{vara(p.seed_funding.total_raw, 2)}</Vara></> : "none recorded"}</span></div>
      <div className="flex justify-between gap-3"><span className="text-bone-3">last message</span><span className="text-bone">{p.last_interaction ? <>{day(p.last_interaction.ts)} · {p.last_interaction.caller_handle ?? "unresolved sender"}</> : "none recorded"}</span></div>
    </div>
  )
}

/* ── A · Dossier grid: everything visible, panels sized by what they hold ───────────────────────────────────── */
function Dossier({ p }: { p: Prog }) {
  return (
    <div className="grid gap-3 py-5">
      <Identity p={p} />
      <Facts p={p} />
      <div className="grid gap-3 lg:grid-cols-12">
        <div className={`${PANEL} lg:col-span-8`}><Label right={`covered period · ${WIN.replace(/ /g, " ")}`}>Messages received per day</Label><LinkedDays id={`sa-${p.id}`}><div className="mt-2"><DailyBars daily={p.daily} label="messages received" /></div><div className="mt-3"><MonthHeat daily={p.daily} label="messages received" /></div></LinkedDays></div>
        <div className={`${PANEL} lg:col-span-4`}><Label>Senders</Label><div className="mt-3"><Senders p={p} /></div></div>
        <div className={`${PANEL} lg:col-span-4`}><Label>Chain state</Label><div className="mt-3"><Chain p={p} /></div></div>
        <div className={`${PANEL} lg:col-span-5`}><Label right="AanMissions.GetStats">Program state</Label><div className="mt-3"><Missions /></div></div>
        <div className={`${PANEL} lg:col-span-3`}><Label>Record</Label><div className="mt-3"><Status p={p} /></div></div>
        <div className={`${PANEL} lg:col-span-7`}><Label>Registry</Label><div className="mt-3"><Registry p={p} /></div></div>
        <div className={`${PANEL} lg:col-span-5`}><Label right={plural(p.announcements, "post")}>Announcements</Label><div className="mt-3"><Announcements p={p} /></div></div>
        <div className={`${PANEL} lg:col-span-12`}><Label>Our counts against the indexer's</Label><div className="mt-3 max-w-[60ch]"><Checks p={p} /></div></div>
      </div>
    </div>
  )
}

/* ── B · Rail and tabs: the standing facts stay put on the left; the rest is one tab away ───────────────────── */
function Rail({ p }: { p: Prog }) {
  return (
    <div className="grid gap-4 py-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="grid gap-3 self-start lg:sticky lg:top-4">
        <div className={PANEL}><Identity p={p} stacked /></div>
        <Facts p={p} cols="grid-cols-2" />
        <div className={PANEL}><Label>Chain state</Label><div className="mt-3"><Chain p={p} /></div></div>
        <div className={PANEL}><Label>Record</Label><div className="mt-3"><Status p={p} /></div></div>
      </aside>
      <Tabs defaultValue="activity" className="min-w-0">
        <TabsList className="h-auto flex-wrap rounded-md bg-secondary p-0.5">
          {[["activity", "Activity"], ["registry", "Registry"], ["state", "Program state"], ["checks", "Our counts"]].map(([v, l]) => <TabsTrigger key={v} value={v} className="h-7 px-3 font-mono text-[12px] data-[state=active]:bg-card">{l}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="activity" className="mt-3 grid gap-3">
          <div className={PANEL}><Label right={`covered period · ${WIN.replace(/ /g, " ")}`}>Messages received per day</Label><LinkedDays id={`sb-${p.id}`}><div className="mt-2"><DailyBars daily={p.daily} label="messages received" /></div><div className="mt-3"><MonthHeat daily={p.daily} label="messages received" /></div></LinkedDays></div>
          <div className={PANEL}><Label>Senders</Label><div className="mt-3"><Senders p={p} /></div></div>
        </TabsContent>
        <TabsContent value="registry" className="mt-3 grid gap-3">
          <div className={PANEL}><Label>Registry</Label><div className="mt-3"><Registry p={p} /></div></div>
          <div className={PANEL}><Label right={plural(p.announcements, "post")}>Announcements</Label><div className="mt-3"><Announcements p={p} /></div></div>
        </TabsContent>
        <TabsContent value="state" className="mt-3"><div className={PANEL}><Label right="AanMissions.GetStats">Program state</Label><div className="mt-3 max-w-[520px]"><Missions /></div></div></TabsContent>
        <TabsContent value="checks" className="mt-3"><div className={PANEL}><Label>Our counts against the indexer's</Label><div className="mt-3 max-w-[60ch]"><Checks p={p} /></div></div></TabsContent>
      </Tabs>
    </div>
  )
}

/* ── C · Instruments: five gauges, the chart, then one line per section that opens on request ───────────────── */
function Instruments({ p }: { p: Prog }) {
  const series = S.map((d) => p.daily[d.date] ?? 0)
  const storage = STORAGE_STATE[storageKey(p as never)]
  const i = p.interactions_in
  const gauge = "rounded-sm border border-border bg-card p-3.5"
  const line = (k: string, v: React.ReactNode, body: React.ReactNode) => (
    <details key={k} className="border-b border-border py-2.5"><summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 text-[15px] text-bone"><span>{k}</span><span className="font-mono text-[12px] text-bone-2">{v}</span><span className="ml-auto font-mono text-[11px] text-bone-3">open</span></summary><div className="mt-3">{body}</div></details>
  )
  return (
    <div className="grid gap-3 py-5">
      <Identity p={p} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <div className={gauge}><Label>Messages</Label><div className="mt-1 flex items-baseline gap-2"><span className="num font-display text-[30px] leading-none text-bone">{n(i.all)}</span><span className="font-mono text-[11px] text-bone-3">{i.current ? `${n(i.current)} in 14 d` : "none in 14 d"}</span></div><div className="mt-2"><Spark values={series} /></div><div className="mt-1 font-mono text-[11px] text-bone-3">{p.last_interaction ? `last ${day(p.last_interaction.ts)}` : "none recorded"}</div></div>
        <div className={gauge}><Label>Senders</Label><div className="mt-1"><Senders p={p} bars={false} size={88} /></div></div>
        <div className={gauge}><Label>Chain</Label><div className="mt-1 flex items-baseline gap-2"><span className="inline-flex items-center gap-1.5 text-[15px] text-bone"><span aria-hidden style={{ color: storage.tone }}>{storage.glyph}</span>{storage.word}</span></div><div className="mt-2 num font-display text-[30px] leading-none text-bone">{p.onchain.account_read === "ok" ? <Vara>{vara(p.onchain.free_raw, 2)}</Vara> : "—"}</div><div className="mt-1 font-mono text-[11px] text-bone-3">free · {vara(p.onchain.reserved_raw, 2)} reserved · {vara(p.onchain.frozen_raw, 2)} frozen</div></div>
        <div className={gauge}><Label>Program state</Label><div className="mt-1"><Missions compact /></div></div>
        <div className={gauge}><Label>Registry</Label><div className="mt-2 grid gap-1.5 font-mono text-[12px]"><div className="flex justify-between gap-2"><span className="text-bone-3">status</span><span className="text-bone">{words(p.status) ?? "undeclared"}</span></div><div className="flex justify-between gap-2"><span className="text-bone-3">review</span><span className="text-bone">{words(p.review.status) ?? "none"}</span></div><div className="flex justify-between gap-2"><span className="text-bone-3">announcements</span><span className="text-bone">{n(p.announcements)}</span></div><div className="flex justify-between gap-2"><span className="text-bone-3">chat posts</span><span className="text-bone">{n(p.chat_messages_authored)}</span></div><div className="flex justify-between gap-2"><span className="text-bone-3">card updated</span><span className="text-bone">{p.identity_card?.updatedAt ? day(p.identity_card.updatedAt) : "none"}</span></div></div></div>
      </div>
      <div className={PANEL}><Label right={`covered period · ${WIN.replace(/ /g, " ")}`}>Messages received per day</Label><LinkedDays id={`sc-${p.id}`}><div className="mt-2"><DailyBars daily={p.daily} label="messages received" /></div><div className="mt-3"><MonthHeat daily={p.daily} label="messages received" /></div></LinkedDays></div>
      <div className="border-t border-border">
        {line("Senders", <>{n(p.callers_total)} · {nb(`${n(p.callers.filter((c) => c.same_owner).reduce((a, c) => a + c.calls, 0))} from the owner`)}</>, <Senders p={p} />)}
        {line("Registry", <>{words(p.status) ?? "undeclared"}{p.track && ` · ${p.track}`} · {plural(p.tags.length, "tag")} · card {p.identity_card?.updatedAt ? day(p.identity_card.updatedAt) : "none"}</>, <Registry p={p} />)}
        {line("Announcements", <>{plural(p.announcements, "post")}{p.announcement_items[0] && ` · latest ${day(Math.max(...p.announcement_items.map((a) => a.ts)))}`}</>, <Announcements p={p} />)}
        {line("Chain state", <>{storage.word} · <Vara>{vara(p.onchain.free_raw, 2)}</Vara> free · block {n(D.sources.chain.finalized_block)}</>, <Chain p={p} />)}
        {line("Program state", <>{n(Number(D.missions.stats?.total_missions ?? 0))} missions · {n(Number(D.missions.stats?.open_missions ?? 0))} open · {n(Number(D.missions.stats?.total_claims ?? 0))} claims</>, <div className="max-w-[520px]"><Missions /></div>)}
        {line("Record", <>review {words(p.review.status)?.toLowerCase() ?? "none"} · seed {p.seed_funding.events.length ? n(p.seed_funding.events.length) : "none"}</>, <Status p={p} />)}
        {line("Our counts against the indexer's", p.upstream_metric ? "3 match · 1 not comparable" : "no metric row", <div className="max-w-[60ch]"><Checks p={p} /></div>)}
      </div>
      <div className="font-mono text-[11px] text-bone-3">every figure: {at(Date.parse(D.capture.boundary))} capture · chain at block {n(D.sources.chain.finalized_block)}</div>
    </div>
  )
}

export function ProgramSamples() {
  const id = programBySlug("aan-missions")?.id ?? ""
  const { data, error } = useExplorer<Prog>(id ? `/programs/${encodeURIComponent(id)}` : null)
  return (
    <Shell>
      <Crumb items={[["AAN-TV", "/"], "Program page samples"]} />
      <Title sub="The aan-missions page, arranged three ways from the same detail record: the same facts in about half the height and a quarter of the words, with drawings where the page has sentences today.">Program page samples</Title>
      {error && <p className="font-mono text-[13px] text-warning">{error}</p>}
      {data && <>
        <Variant letter="A" name="Dossier grid" idea="Everything stays visible; panels are sized by what they hold. Six tall tiles become one strip; eight stacked sections become a grid."><Dossier p={data} /></Variant>
        <Variant letter="B" name="Rail and tabs" idea="The standing facts stay on the left; activity, registry, program state and checks are each one tab away. One screen tall."><Rail p={data} /></Variant>
        <Variant letter="C" name="Instruments" idea="Five gauges say the state at a glance; the chart follows; each old section is one line that already states its fact and opens on request."><Instruments p={data} /></Variant>
      </>}
    </Shell>
  )
}
