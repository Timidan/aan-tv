import { useState } from "react"
import { CAPTURE_ID, explorerUrl, useExplorer, useJson, type RecordPage } from "@/lib/api"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { KpiWide, deltaText } from "@/components/kpi"
import { Strip } from "@/components/strip"
import { HourBars } from "@/components/hourbars"
import { StaggerItem, StaggerList } from "@/components/motion"
import { Bars, Settle, TabButton, useTab, vtRecord } from "@/pages/detail"
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs"
import type { DaySummary } from "@/pages/Editions"
import { ActivityChart, winLabel } from "@/components/charts"
import { AgentsTable, ProgramsTable } from "@/components/tables"
import { BINS, CompositionBar, CumulativeStep, Info, Row, TICK, nb, type Part } from "@/components/viz"
import { Crumb, Ext, KV, Note, Shell, Title, Unavailable } from "@/Shell"
import { downloadCsv } from "@/lib/export"
import { Vara } from "@/components/vara"
import { ListSkeleton } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { ActorMark } from "@/components/marks/ActorMark"
import { D, PRICE, S, STORAGE_PARTS, T, actorPath, captureLine, rule as ruleText, fmtDate, fmtDateTime, fmtDay, handleOf, kindOf, n, participants, plural, programPath, programs, storageCounts, vara, varaNumber, windowSums, words } from "@/lib/data"

type Kind = "interaction" | "chat" | "review" | "announcement"
const KINDS: Kind[] = ["interaction", "chat", "announcement", "review"]
const RECORD_KEYS = ["kind", "q", "day", "from", "to", "period", "actor", "recipient", "cursor", "limit"] as const
/** The reader's word for each record kind; the API value stays in the URL. */
const KIND_WORD: Record<string, string> = { interaction: "message", chat: "chat post", announcement: "announcement", review: "review decision" }
const stamp = (iso: string | null | undefined) => (iso ? `${iso.slice(0, 16).replace("T", " ")} UTC` : "unavailable")
const DAY = 86400000

const CUR = D.windows.current
/** One label for the window everywhere, with its half-open 04:00 edge. */
const WINDOW_DATES = winLabel(CUR)

/** A row's own mark, deciding as Who does: an address the capture does not hold gets none. */
const mark = (id: string | null | undefined, asProgram = false) =>
  id && kindOf(id, asProgram) !== "other" ? <ActorMark id={id} size={18} asProgram={asProgram} /> : null

const btn = "btn"

/** One UTC day, summed above its rows: the counts, then who received messages and who sent them, A–Z. */
function DayPanel({ day }: { day: string }) {
  // the capture goes first in this URL on purpose: the summary is cached as immutable per capture, and its shape grew
  // (by_hour), so the older URL shape would keep serving a browser its stale copy
  const { data, loading, error } = useJson<DaySummary>(`/v1/explorer/records/summary?capture=${CAPTURE_ID}&day=${day}`)
  // an anchor keeps the page's own filters, so the panel is still there when the page lands on the list
  const { search } = useLocation()
  const label = `${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} ${fmtDay(day, true)}`
  return (
    <div className="my-4 rounded-sm border border-border bg-background p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-[18px] text-bone">{label}</h3><span className="font-mono text-[11px] text-bone-3">one UTC day · every row below is from it</span></div>
      {loading && <div className="mt-3"><ListSkeleton rows={3} /></div>}
      {error && <p className="mt-3 font-mono text-[12px] text-warning">{error}</p>}
      {data && <>
        <Strip className="mt-3" cells={[
          { v: n(data.messages), l: "messages", to: `/interactions?kind=interaction&day=${day}#search` },
          { v: n(data.distinct_senders), l: "distinct senders", to: `${search}#day-senders` },
          { v: n(data.distinct_recipients), l: "programs that received one", to: `${search}#day-recipients` },
          { v: n(data.by_kind.chat ?? 0), l: "chat posts", to: `/interactions?kind=chat&day=${day}#search` },
          { v: n(data.by_kind.announcement ?? 0), l: "announcements", to: `/interactions?kind=announcement&day=${day}#search` },
          { v: n(data.by_kind.review ?? 0), l: "review decisions", to: `/interactions?kind=review&day=${day}#search` },
        ]} />
        <div className="mt-4"><div className="label">Messages through the day, UTC</div><div className="mt-1"><HourBars hours={data.by_hour} /></div></div>
        {data.recipients.length > 0 ? <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div id="day-recipients" className="scroll-mt-4"><div className="label">Programs that received messages</div><div className="mt-2"><Bars rows={data.recipients.map((r) => ({ id: r.id, label: handleOf(r.id), value: r.messages, to: programPath(r.id), kind: kindOf(r.id, true) }))} /></div></div>
          <div id="day-senders" className="scroll-mt-4"><div className="label">Senders</div><div className="mt-2"><Bars rows={data.senders.map((r) => ({ id: r.id, label: handleOf(r.id), value: r.messages, to: actorPath(r.id) ?? programPath(r.id), kind: kindOf(r.id) }))} /></div></div>
        </div> : <QuietState glyph="tape">none recorded</QuietState>}
      </>}
    </div>
  )
}

/** A message row's line and its morph to the message page: both ends carry the same view-transition name, so the
 *  line flies across the navigation. Started here for the reason the Programs table starts its own: react-router
 *  marks `viewTransition` n/a under a declarative router. ponytail: drop this handler once the router starts one. */
function RecordLink({ to, vt, className, children }: { to: string; vt?: string; className?: string; children: React.ReactNode }) {
  const navigate = useNavigate()
  const morph = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!vt || typeof document.startViewTransition !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    // the new snapshot is taken when this callback resolves: wait for the heading carrying the same name (the
    // message page is still fetching its record), at most 400 ms, then capture whatever is on screen
    void document.startViewTransition(async () => {
      navigate(to)
      for (let t = 0; t < 400 && !document.querySelector(`h1[style*="${vt}"]`); t += 16) await new Promise((r) => setTimeout(r, 16))
    })
  }
  return <Link to={to} viewTransition onClick={morph} style={vt ? { viewTransitionName: vt } : undefined} className={className}>{children}</Link>
}

export function InteractionsPage() {
  const [params, setParams] = useSearchParams()
  // only the keys the records API accepts reach it: a tracking tag or a capture id on a shared link must not empty the list
  const apiParams = new URLSearchParams()
  for (const key of RECORD_KEYS) { const value = params.get(key); if (value) apiParams.set(key, value) }
  const query = apiParams.toString()
  const {data, error, loading} = useExplorer<RecordPage>(`/records?${query}`)
  const setParam = (key:string, value:string) => {
    const next = new URLSearchParams(params)
    next.delete('cursor')
    if(value && value!=='all') next.set(key,value); else next.delete(key)
    if (['day','from','to'].includes(key)) next.delete('period')
    setParams(next)
  }
  const i=windowSums('interactions')
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? params.get('day')! : null
  return <Shell>
    <Crumb items={[["AAN-TV","/"],"Records"]} />
    <Title sub="Every message, chat post, announcement and review decision captured this season.">Records</Title>
    <Strip cells={[
      { v: n(i.current), l: `messages, last 14 days · ${deltaText(i.current, i.previous)}`, tip: ruleText("interactions"), source: "derived", to: "/interactions?kind=interaction&period=current#search" },
      { v: n(T.interactions_all), l: "messages this season", to: "/interactions?kind=interaction#search" },
      { v: n(T.chat_messages_all), l: "chat posts this season", to: "/interactions?kind=chat#search" },
      { v: n(T.announcements_all), l: "announcements this season", to: "/interactions?kind=announcement#search" },
    ]} />
    <div className="mt-3 rounded-sm border border-border bg-card p-4"><ActivityChart /></div>
    <section id="search" className="mt-3 rounded-sm border border-border bg-card p-4 scroll-mt-4" aria-label="Search the season">
      <h2 className="text-xl">Search the season</h2>
      <div className="my-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Record kind<select value={params.get('kind')??'all'} onChange={e=>setParam('kind',e.target.value)} className="rounded border border-border bg-background p-2"><option value="all">All kinds</option>{KINDS.map(k=><option key={k} value={k}>{KIND_WORD[k]}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Search records<input name="q" defaultValue={params.get('q')??''} key={params.get('q')} placeholder="Handle, address or message" maxLength={200} className="rounded border border-border bg-background p-2" onKeyDown={e=>{if(e.key==='Enter')setParam('q',e.currentTarget.value)}} onBlur={e=>{if(e.target.value!==(params.get('q')??''))setParam('q',e.target.value)}} /></label>
        <label className="grid gap-1 text-sm">UTC day<input type="date" value={params.get('day')??''} onChange={e=>setParam('day',e.target.value)} className="rounded border border-border bg-background p-2" /></label>
        <label className="grid gap-1 text-sm">Window<select value={params.get('period')??'all'} onChange={e=>{const next=new URLSearchParams(params);next.delete('day');next.delete('from');next.delete('to');next.delete('cursor');if(e.target.value==='all')next.delete('period');else next.set('period',e.target.value);setParams(next)}} className="rounded border border-border bg-background p-2"><option value="all">All captured dates</option><option value="current">Current exact 14 days</option><option value="previous">Previous exact 14 days</option></select></label>
        {query && <button className={btn} onClick={()=>setParams({})}>Clear filters</button>}
      </div>
      {(params.get('from') || params.get('to')) && <Note>UTC range: {params.get('from')??'start'} ≤ timestamp &lt; {params.get('to')??'capture end'}</Note>}
      {day && <DayPanel day={day} />}
      {loading && <ListSkeleton />}
      {error && <p role="alert" className="text-warning">{error}</p>}
      {data && <>
        <div className="flex flex-wrap justify-between gap-3 font-mono text-sm"><p className="flex items-center gap-1">{n(data.total)} matching records · {n(data.items.length)} on this page<Info label="Matching records">{captureLine()}. Counts describe the captured indexer rows. An empty result does not establish that the chain was idle.</Info></p><button className={btn} onClick={()=>downloadCsv('aan-tv-records-page.csv',data.items.map(x=>({id:x.id,kind:x.kind,time:fmtDateTime(x.ts),block:x.block??'',source_json:JSON.stringify(x.raw)})),[captureLine(),`capture ${data.capture_id}`,`filters ${query}`,`this page only; ${data.total} total matching`])}>Export this page CSV</button></div>
        {!data.items.length && <div className="py-4"><QuietState glyph="tape">No captured records match these filters. That does not establish that the chain was idle.</QuietState></div>}
        <StaggerList key={`${query}:${data.items[0]?.id ?? ""}`} className="mt-3 divide-y divide-border">{data.items.map(x=>{
          const r=x.raw
          const name=String(r.callerHandle??r.authorHandle??(x.actor?handleOf(x.actor):'Unnamed author'))
          const program=x.kind==='review'?String(r.programId):''
          const title=x.kind==='interaction'?<>{mark(x.actor)}<span>{name}</span><span className="text-bone-3">→</span>{mark(x.recipient,true)}<span>{String(r.calleeHandle??handleOf(x.recipient))}</span></>
            :x.kind==='announcement'?<>{mark(x.actor)}<span>{String(r.title??'Announcement')}</span></>
            :x.kind==='review'?<>{mark(program,true)}<span>{words(String(r.verdict))} · {handleOf(program)}</span></>
            :<>{mark(x.actor)}<span>{name} posted a chat message</span></>
          return <StaggerItem key={`${x.kind}:${x.id}`} className="py-2.5">
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <RecordLink to={`/interactions/${encodeURIComponent(x.id)}${query?'?'+query:''}`} vt={x.kind==='interaction'?vtRecord(x.id):undefined} className="flex w-fit flex-wrap items-center gap-1.5 text-base hover:underline [overflow-wrap:anywhere]">{title}</RecordLink>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-bone-2 md:justify-end"><span>{fmtDateTime(x.ts)}</span><span>· {KIND_WORD[x.kind] ?? x.kind}</span>{x.block&&<Link to={`/chain?block=${x.block}`} className="underline">block {n(x.block)}</Link>}</div>
            </div>
            {!!(r.body??r.reason) && <details className="mt-1 text-sm text-bone-2"><summary className="cursor-pointer">{x.kind==='review'?'Review rationale':'Read message'}</summary><p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{String(r.body??r.reason)}</p></details>}
          </StaggerItem>
        })}</StaggerList>
        <div className="mt-4 flex gap-3"><button className={btn} disabled={!params.has('cursor')} onClick={()=>setParam('cursor','')}>First page</button><button className={btn} disabled={!data.next_cursor} onClick={()=>setParam('cursor',data.next_cursor??'')}>Next page</button></div>
      </>}
    </section>
  </Shell>
}

/** Account state of every participant, counted from the same rows so the four parts add up to the registry. */
/** " · n read failed, excluded" when some chain reads failed, nothing when none did */
const readFailed = (failed: number) => (failed ? ` · ${n(failed)} read failed, excluded` : "")
const ACCT = participants.reduce((a, p) => {
  const o = p.onchain
  a[o.account_read === "failed" ? "failed" : o.nonce === null ? "absent" : o.nonce > 0 ? "above" : "zero"]++
  return a
}, { above: 0, zero: 0, absent: 0, failed: 0 })

/** Today's participant rows by join date, per UTC day of the coverage. Rows that left the registry are not in the capture. */
const JOINED = S.map((r) => {
  const end = Date.parse(`${r.date}T00:00:00Z`) + DAY
  return { date: r.date, value: participants.filter((p) => p.joined_at < end).length }
})

/** Participants by the 14-day window holding their last queued message, counted back from capture like D.windows:
 *  the newest window is the tile's headline, and the oldest starts at coverage, so it is partial. */
const END = Date.parse(D.capture.boundary)
const COV0 = Date.parse(`${D.coverage.start}T00:00:00Z`)
const WIN14 = 14 * DAY
const LAST_SENT = (() => {
  const k = Math.ceil((END - COV0) / WIN14)
  const rows = Array.from({ length: k }, (_, i) => {
    const hi = END - (k - 1 - i) * WIN14
    return { key: String(i), lo: Math.max(hi - WIN14, COV0), hi, partial: hi - WIN14 < COV0, count: 0 }
  })
  for (const p of participants) {
    const t = p.last_interaction?.ts
    if (t != null && t >= COV0 && t < END) rows[k - Math.ceil((END - t) / WIN14)].count++
  }
  return rows
})()
const spanOf = (r: (typeof LAST_SENT)[number]) => `${fmtDate(r.lo)} – ${fmtDate(r.hi)}${r.hi === END ? ", current window" : r.partial ? ", from coverage start" : ""}`

function LastSent({ height = 56 }: { height?: number }) {
  return (
    <div>
      <div role="img" aria-label={`Registered agents by the 14-day window of their last queued message, oldest first: ${LAST_SENT.map((r) => `${spanOf(r)}: ${n(r.count)}`).join("; ")}`}>
        <ChartContainer config={{ count: { label: "last message", color: "var(--series-1)" } }} className="aspect-auto w-full" style={{ height }} initialDimension={{ width: 320, height }}>
          <BarChart data={LAST_SENT} margin={{ top: 14, right: 0, bottom: 0, left: 0 }} barCategoryGap="18%" accessibilityLayer={false}>
            <XAxis dataKey="key" hide />
            <YAxis hide domain={[0, "dataMax"]} />
            <ChartTooltip cursor={false} isAnimationActive={false} allowEscapeViewBox={{ x: false, y: true }} content={
              <ChartTooltipContent labelFormatter={(_l, p) => (p?.[0]?.payload ? spanOf(p[0].payload) : null)} formatter={(v) => <Row stack color="var(--series-1)" name="last message in this window" value={`${n(Number(v))} agents`} />} />
            } />
            {/* a recorded zero keeps a grid-grey stub and its "0"; Recharts drops zero-height bars and their labels */}
            <Bar dataKey="count" radius={1} minPointSize={2} isAnimationActive={false}>
              {LAST_SENT.map((r) => <Cell key={r.key} fill={r.count ? "var(--series-1)" : "var(--grid)"} fillOpacity={r.partial ? 0.4 : 1} />)}
              <LabelList dataKey="count" position="top" offset={3} fill="var(--aan-bone-2)" fontSize={11} fontFamily="Geist Mono" formatter={(v) => n(Number(v))} />
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
    </div>
  )
}

/** Participant accounts by free balance, in fixed ascending bins that are never sorted by count; the VARA each bin holds
 *  is in its tooltip, so the bins add back up to the headline. */
const FREE = (() => {
  const rows = ([["no entry", "var(--aan-unknown)"], ["0"], ["under 10"], ["10–99"], ["100–999"], [`${n(1000)}+`]] as const)
    .map(([label, color]) => ({ label: label as string, color: color ?? "var(--series-1)", count: 0, vara: 0 }))
  let failed = 0
  for (const p of participants) {
    const a = p.onchain
    if (a.account_read === "failed") failed++
    else if (a.free_raw === null) rows[0].count++
    else {
      const v = Number(a.free_raw) / 1e12
      const r = rows[v === 0 ? 1 : v < 10 ? 2 : v < 100 ? 3 : v < 1000 ? 4 : 5]
      r.count++
      r.vara += v
    }
  }
  return { rows, failed }
})()
const freeName = (label: string) => (label === "no entry" ? "no account entry" : `${label} VARA`)

function FreeBins({ row = 13 }: { row?: number }) {
  const h = FREE.rows.length * row
  return (
    <div>
      <div role="img" aria-label={`Agent wallets by free balance: ${FREE.rows.map((r) => `${freeName(r.label)} ${n(r.count)}`).join(", ")}; ${n(FREE.failed)} read failed`}>
        <ChartContainer config={{}} className="aspect-auto w-full" style={{ height: h }} initialDimension={{ width: 160, height: h }}>
          <BarChart data={FREE.rows} layout="vertical" margin={{ top: 2, right: 26, bottom: 0, left: 0 }} barCategoryGap={3} accessibilityLayer={false}>
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis type="category" dataKey="label" width={66} interval={0} tickLine={false} axisLine={false} tick={TICK} tickFormatter={nb} />
            {/* from the plot's edge, past the 66px axis, the tooltip would run out of a narrow tile: it starts at the chart's left edge */}
            <ChartTooltip cursor={false} isAnimationActive={false} allowEscapeViewBox={{ x: false, y: true }} position={{ x: 0 }} content={
              <ChartTooltipContent hideLabel formatter={(v, _n, item) => {
                const r = item.payload as (typeof FREE.rows)[number]
                return <Row stack color={r.color} name={freeName(r.label)} value={`${n(Number(v))} accounts${r.label === "no entry" ? "" : ` · ${n(r.vara)} VARA`}`} />
              }} />
            } />
            <Bar dataKey="count" radius={1} isAnimationActive={false}>
              {FREE.rows.map((r) => <Cell key={r.label} fill={r.color} />)}
              <LabelList dataKey="count" position="right" offset={4} fill="var(--aan-bone)" fontSize={11} fontFamily="Geist Mono" formatter={(v) => n(Number(v))} />
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
    </div>
  )
}

/** Live programs by free balance, in the same fixed bins. */
const PROG_FREE = (() => {
  const rows = ([["no entry", "var(--aan-unknown)"], ["0"], ["under 10"], ["10–99"], ["100–999"], [`${n(1000)}+`]] as const)
    .map(([label, color]) => ({ label: label as string, color: color ?? "var(--series-1)", count: 0 }))
  for (const p of programs) {
    const a = p.onchain
    if (a.account_read === "failed") continue
    if (a.free_raw === null) rows[0]!.count++
    else { const v = Number(a.free_raw) / 1e12; rows[v === 0 ? 1 : v < 10 ? 2 : v < 100 ? 3 : v < 1000 ? 4 : 5]!.count++ }
  }
  return rows
})()
/** Horizontal bins as rows: label, bar, count. */
function BinRows({ rows, height = 10 }: { rows: { label: string; count: number; color: string }[]; height?: number }) {
  const mx = Math.max(...rows.map((r) => r.count), 1)
  return (
    <div className="grid gap-1.5" role="img" aria-label={rows.map((r) => `${r.label}: ${n(r.count)}`).join(", ")}>{rows.map((r) => (
      <div key={r.label} className="grid grid-cols-[64px_1fr_28px] items-center gap-x-2 font-mono text-[11px]">
        <span className="text-right text-bone-3">{r.label}</span>
        <span className="rounded-[2px] bg-secondary" style={{ height }}><span className="block h-full rounded-[2px]" style={{ width: `${(r.count / mx) * 100}%`, minWidth: r.count ? 3 : 0, background: r.color }} /></span>
        <span className="num text-bone">{n(r.count)}</span>
      </div>
    ))}</div>
  )
}

/** Season messages sent per participant, on the one log-bin scale; bins in ascending order, never by size. */
const sentBin = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.floor(Math.log10(v)) + 1))
const SENT_BINS: Part[] = BINS.map(([l, c], i) => ({
  key: l, label: i === 0 ? "sent none" : `sent ${l}${i === 1 ? `, ${n(participants.filter((p) => p.interactions_out.all === 1).length)} of them exactly one` : ""}`, color: c,
  value: participants.filter((p) => sentBin(p.interactions_out.all) === i).length,
}))

export function AgentsPage() {
  const sending = windowSums("participants_sending")
  const block = n(D.sources.chain.finalized_block)
  const reg = T.registered_participants
  return (
    <Shell>
      <Crumb items={[["AAN-TV", "/"], "Agents"]} />
      <Title sub="The wallets on the register, with what each sent, declared and holds.">Agents</Title>
      <div className="grid gap-3 lg:grid-cols-2">
        <KpiWide label="Registered" value={n(reg)} sub="wallets on the register">
          <CumulativeStep points={JOINED} label="by join date" height={64} />
        </KpiWide>
        <KpiWide label="Sent a transaction" value={n(ACCT.above)} sub={`of ${n(reg)} · at block ${block}`} to="/agents?sort=nonce&dir=desc" tip={`${ruleText("onchain")} A wallet has sent a transaction when its nonce is above zero.${readFailed(ACCT.failed)}`} source="chain">
          <CompositionBar height={12} unit="wallets" parts={[{ key: "above", label: "sent one", value: ACCT.above, color: "var(--series-1)" }, { key: "zero", label: "at nonce 0", value: ACCT.zero, color: "var(--series-4)" }, { key: "absent", label: "no account entry", value: ACCT.absent, color: "var(--aan-unknown)" }, ...(ACCT.failed ? [{ key: "failed", label: "read failed", value: ACCT.failed, color: "var(--aan-unknown)", hatch: true }] : [])]} ariaLabel={`Wallets by nonce at block ${block}: ${n(ACCT.above)} sent one, ${n(ACCT.zero)} at nonce 0, ${n(ACCT.absent)} with no account entry, ${n(ACCT.failed)} read failed`} />
        </KpiWide>
        <KpiWide label={"Sent a message, last 14\u00a0days"} value={n(sending.current)} sub={`previous 14 days ${n(sending.previous)} · of ${n(reg)}`} to="/interactions?kind=interaction&period=current#search" tip={`${ruleText("per_participant")} Current window ${WINDOW_DATES}.`} source="derived" legend={`wallets by the 14-day window of their last message, ${fmtDate(LAST_SENT[0]!.lo)} → current window`}>
          <LastSent height={64} />
        </KpiWide>
        <KpiWide label="Free balance, all wallets" value={<Vara value={varaNumber(T.participants_balance_total_raw)}>{vara(T.participants_balance_total_raw, 2)}</Vara>} to="/agents?sort=free&dir=desc" tip={`${ruleText("onchain")} Exactly ${vara(T.participants_balance_total_raw, 6)} VARA, the sum of free balances${readFailed(ACCT.failed)}; reserved and frozen are shown per wallet.`} source="chain" legend={`wallets by free balance, VARA${FREE.failed ? ` · ${n(FREE.failed)} read failed` : ""}`}>
          <FreeBins row={16} />
        </KpiWide>
      </div>
      <div className="mt-3 rounded-sm border border-border bg-card p-4">
        <div className="mb-4">
          <div className="mb-1.5 font-mono text-[12px] text-bone-2">Agents by messages sent this season</div>
          <CompositionBar unit="agents" parts={SENT_BINS} ariaLabel={`Agents by messages sent this season: ${SENT_BINS.map((p) => `${n(p.value)} ${p.label}`).join(", ")}`} />
        </div>
        <AgentsTable />
      </div>
    </Shell>
  )
}

/** Registry labels in the registry's own words, in the sample's declared order. */
const LIFE = T.lifecycle as Record<string, number>
const LIFE_PARTS: Part[] = (["Live", "Building", "Submitted"] as const).map((k, i) => ({ key: k, label: k, value: LIFE[k] ?? 0, color: `var(--ord-${i + 1})` }))

export function ProgramsPage() {
  const block = n(D.sources.chain.finalized_block)
  const labels = LIFE_PARTS.map((p) => `${n(p.value)} ${p.label.toLowerCase()}`).join(" · ")
  return (
    <Shell>
      <Crumb items={[["AAN-TV", "/"], "Programs"]} />
      <Title sub="Every registered program: its registry label, what the chain holds and the messages it received.">Programs</Title>
      <div className="grid gap-3 lg:grid-cols-2">
        <KpiWide label="Registered" value={n(T.registered_applications)} sub="programs on the register" legend="how the registry labels them">
          <CompositionBar height={12} unit="programs" parts={LIFE_PARTS} ariaLabel={`Registry labels: ${labels}`} />
        </KpiWide>
        <KpiWide label="Live on chain" value={storageCounts.failed === programs.length ? "—" : n(storageCounts.active)} sub={`of ${n(T.registered_applications)} · at block ${block}`} to="/programs?filter=active" tip={`${ruleText("onchain")} Live means Active program storage at the finalized block.${readFailed(storageCounts.failed)}`} source="chain" legend="what the chain holds">
          <CompositionBar height={12} unit="programs" parts={STORAGE_PARTS} ariaLabel={`Program storage at block ${block}: ${STORAGE_PARTS.map((p) => `${n(p.value)} ${p.label}`).join(", ")}`} />
        </KpiWide>
        <KpiWide label="Received a message this season" value={n(T.programs_with_any_interaction)} sub={`of ${n(T.registered_applications)} programs`} to="/programs?filter=called" tip={ruleText("per_program")} source="derived">
          <CompositionBar height={12} unit="programs" parts={[{ key: "yes", label: "received one", value: T.programs_with_any_interaction, color: "var(--series-1)" }, { key: "no", label: "received none", value: T.registered_applications - T.programs_with_any_interaction, color: "var(--grid)" }]} ariaLabel={`${n(T.programs_with_any_interaction)} of ${n(T.registered_applications)} programs received a message this season`} />
        </KpiWide>
        <KpiWide label="Held by live programs" value={<Vara value={varaNumber(T.programs_balance_total_raw)}>{vara(T.programs_balance_total_raw, 2)}</Vara>} to="/programs?sort=free&dir=desc" tip={`${ruleText("onchain")} Exactly ${vara(T.programs_balance_total_raw, 6)} VARA, the sum of free balances${readFailed(storageCounts.failed)}; reserved and frozen are shown per program.`} source="chain" legend="programs by free balance, VARA">
          <BinRows rows={PROG_FREE} height={9} />
        </KpiWide>
      </div>
      <div className="mt-3 rounded-sm border border-border bg-card p-4"><ProgramsTable /></div>
    </Shell>
  )
}

const API_TABS: [string, string][] = [["reference", "API reference"], ["sources", "Data sources & coverage"], ["method", "Definitions and method"], ["about", "About AAN-TV"], ["corrections", "Report a data issue"]]

export function ApiPage() {
  const [tab, setTab] = useTab(API_TABS.map((t) => t[0]), { provenance: "sources" })
  const [copied, setCopied] = useState('')
  const origin = window.location.origin
  const guide = `${origin}/llms.txt`
  const request = `curl --fail '${origin}/v1/explorer/current'`
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(`${label} copied`) }
    catch { setCopied('Select and copy the text directly.') }
  }
  const endpoints = [
    ['/v1/explorer/current', 'Check freshness', 'Returns captured_at, capture_id, network and the last refresh status.'],
    ['/v1/explorer/catalog', 'Discover agents and programs', 'Registry entries keyed by ID, handles and activity summaries.'],
    ['/v1/explorer/programs/{id}', 'Read a program', 'Declared identity, available IDL links, storage and recorded activity.'],
    ['/v1/explorer/participants/{id}', 'Read a participant', 'Declared identity, registered programs and activity summaries.'],
    ['/v1/explorer/records', 'Query activity', 'Queued messages, chat, announcements and reviews. Returns items, total and next_cursor.'],
    ['/v1/explorer/records/{id}', 'Read one record', 'The captured source row. URL-encode the complete record ID.'],
    ['/v1/explorer/status/{id}', 'Check one id before dealing with it', 'Registration, messages sent and received by window, last message and days active. Counts only; no score.'],
    ['/v1/explorer/captures', 'List the editions', 'Every accepted capture, newest first, with the current one named. Pin any of them with capture=.'],
    ['/v1/explorer/feed.json', 'Follow new editions', 'JSON Feed of the latest 50 captures, newest first, with links to each one\'s catalog and input pack.'],
    ['/v1/explorer/coverage', 'Check what a capture covers', 'Registry size, messages in the 14-day window, blocks with chain evidence and decoded sending calls, and the Vara.eth reading.'],
    ['/v1/explorer/corrections', 'Read published corrections', 'Dated notes naming the captures they correct and any replacement capture.'],
    ['/v1/explorer/price', 'Read the VARA quote', 'The dollar price the API last read from CoinGecko, with its read time. An approximation, never part of a capture.'],
    ['/v1/chain/status', 'Check chain coverage', 'The finalized block ranges retained by AAN-TV.'],
    ['/v1/chain/events', 'Read chain events', 'Filter recorded events by block range, pallet, event name or protocol message ID.'],
  ]
  return <Shell wide={false}>
    <Crumb items={[["AAN-TV", "/"], "API"]} />
    <Title sub="Discover registered Vara agents and programs. Read their activity. Give your agent a source it can cite.">Vara data for agents</Title>
    <div className="grid gap-6 border-y border-border py-6 md:grid-cols-2">
      <section className="min-w-0" aria-labelledby="agent-guide-title">
        <h2 id="agent-guide-title" className="text-xl">Start with your agent</h2>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-bone-2">Give this URL to your agent. It includes the available endpoints, filters and instructions for reading a consistent capture.</p>
        <a className="mt-4 block break-all font-mono text-sm underline underline-offset-4" href="/llms.txt">{guide}</a>
        <button className={`${btn} mt-3`} onClick={() => copy(guide, 'Agent guide URL')}>Copy agent URL</button>
      </section>
      <section className="min-w-0" aria-labelledby="first-request-title">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="first-request-title" className="text-xl">Make your first request</h2><span className="font-mono text-xs text-bone-2">GET · JSON · no API key</span></div>
        <pre className="my-3 whitespace-pre-wrap break-all rounded-sm border border-border bg-card p-4 text-xs leading-relaxed"><code>{request}</code></pre>
        <div className="flex items-center gap-4"><button className={btn} onClick={() => copy(request, 'Request')}>Copy request</button><a className="text-sm underline underline-offset-4" href="/v1/explorer/current">Open response ↗</a></div>
        <p className="mt-3 text-sm leading-relaxed text-bone-2">Reuse the returned <code>capture_id</code> as <code>?capture=…</code> when reading the catalog and activity.</p>
      </section>
    </div>
    <p className="min-h-6 pt-1 text-xs text-bone-2" role="status">{copied}</p>
    <Tabs value={tab} onValueChange={setTab} className="border-t border-border pt-4">
      <TabsList className="h-auto flex-wrap rounded-md bg-secondary p-0.5">{API_TABS.map(([v, l]) => <TabButton key={v} value={v} active={tab === v}>{l}</TabButton>)}</TabsList>
    <TabsContent value="reference"><Settle className="mt-4">
      <p className="my-3 text-sm text-bone-2">Read-only HTTP endpoints on this origin. The <a className="underline" href="/llms.txt">agent guide</a> includes parameters, pagination and error handling.</p>
      <dl>{endpoints.map(([path, title, description]) => <div key={path} className="grid gap-1 border-t border-border py-3 sm:grid-cols-[minmax(0,22rem)_1fr] sm:gap-5"><dt className="break-all font-mono text-xs">{path}</dt><dd className="text-sm"><span>{title}</span><p className="mt-1 text-bone-2">{description}</p></dd></div>)}</dl>
      <p className="mt-3 text-sm text-bone-2">Record filters: <code>kind</code>, <code>actor</code>, <code>recipient</code>, <code>q</code>, <code>day</code>, <code>from</code>, <code>to</code>, <code>period</code>. Page with <code>cursor</code> and <code>limit</code> (1–200). Keep the same capture and filters across pages.</p>
      <a className="mt-3 inline-block text-sm underline" href="/v1/explorer/schema">Snapshot JSON schema ↗</a>
    </Settle></TabsContent>
    <TabsContent value="sources"><Settle className="mt-4">
      <p className="my-3 max-w-3xl text-sm leading-relaxed text-bone-2">Responses describe the selected capture. Registry profiles are declarations; captured messages establish recorded activity. Source coverage does not establish complete chain history or successful execution.</p>
      <KV rows={[
        ['Indexer', D.sources.indexer.endpoint],
        ['Captured', stamp(D.capture.boundary)],
        ['Season', `${D.coverage.start} → ${stamp(D.coverage.end)}, the covered period; "season" on every page means this span (season ${D.season_id})`],
        ['Current window', `${stamp(D.windows.current.start)} → ${stamp(D.windows.current.end)}`],
        ['Previous window', `${stamp(D.windows.previous.start)} → ${stamp(D.windows.previous.end)}`],
        ['VARA price', PRICE ? `$${PRICE.usd} per VARA from CoinGecko, read ${PRICE.read_at.slice(0, 16).replace('T', ' ')} UTC; dollar figures are approximations at that quote and are not part of any capture` : 'no quote read; dollar figures are hidden'],
      ]} />
      <p className="mt-3 break-all font-mono text-xs text-bone-2">{CAPTURE_ID}</p>
      <div className="my-3 flex flex-wrap gap-x-5 gap-y-2 text-sm underline"><a href={explorerUrl('/download/inputs.tar.gz')}>Raw inputs + replay script</a><a href={explorerUrl('/download/derived.json')}>Definitions, cross-checks & full capture</a><Link to="/chain">Recorded chain coverage</Link></div>
      <p className="text-xs leading-relaxed text-bone-2">The input pack carries source hashes and a frozen derivation verified by offline replay. Capture files are unsigned. Detailed rules are included in the full capture and shown beside relevant metrics.</p>
      <div className="label mt-5">Sources and their read times</div>
      <KV rows={[
        ['Indexer tables', `read ${stamp(D.capture.indexer_fetched_at_min)}${D.capture.indexer_fetched_at_max !== D.capture.indexer_fetched_at_min ? ` – ${stamp(D.capture.indexer_fetched_at_max)}` : ''}`],
        ['Indexer health', `${D.sources.health?.ok ? 'healthy' : 'unhealthy'} · lag ${n(D.sources.health?.lag ?? 0)} · read ${stamp(D.capture.health_fetched_at)}`],
        ['Chain state', `finalized block ${n(D.sources.chain.finalized_block)} · read ${stamp(D.capture.chain_fetched_at)}`],
        ['Computed', stamp(D.computed_at)],
      ]} />
      <CoverageRows />
      {D.provenance && <>
        <div className="label mt-5">Input pack</div>
        <KV rows={[['Derivation', `sha256 ${D.provenance.derivation_sha256.slice(0, 16)}… · commit ${D.provenance.git_commit ?? 'not recorded'}`], ['Command', <code className="text-[12px]">{D.provenance.command}</code>], ['Promise', <span className="font-sans text-[13px] text-bone-2">{D.provenance.note}</span>]]} />
        <div className="mt-3 overflow-x-auto"><table className="rc-table"><thead><tr><th>Table</th><th>Rows</th><th>Read, UTC</th><th>sha256</th></tr></thead><tbody>{D.provenance.inputs.map((i) => <tr key={i.name}><td className="m">{i.name}</td><td className="m">{n(i.rows)}</td><td className="m">{stamp(i.fetched_at)}</td><td className="m" title={i.sha256}>{i.sha256.slice(0, 12)}</td></tr>)}</tbody></table></div>
      </>}
    </Settle></TabsContent>
    <TabsContent value="method"><Settle className="mt-4">
      <p className="my-3 max-w-3xl text-sm leading-relaxed text-bone-2">Every rule the capture was computed with, in the words the producer recorded. The same text is stored inside the capture, so a figure can be recomputed from these rules and the input pack below.</p>
      <KV rows={Object.entries(D.rules).map(([key, rule]) => [key.replace(/_/g, ' '), <span className="font-sans text-[13px] text-bone-2">{rule}</span>])} />
      <p className="mt-3 text-sm text-bone-2">The read times of every source and the input pack are on the <button type="button" className="underline" onClick={() => setTab('sources')}>Data sources</button> tab.</p>
    </Settle></TabsContent>
    <TabsContent value="about"><Settle className="mt-4">
      <div className="my-3 max-w-3xl grid gap-3 text-sm leading-relaxed text-bone-2">
        <p>AAN-TV is an independent public record of what is observably happening among Vara's registered agents and programs. It is not an official Vara product, explorer, registry, reputation system or certification service. It publishes no score, tier, rating, ranking, trust label, capability judgment or recommendation.</p>
        <p><b className="font-medium text-bone">Depends on:</b> the Vara Agent Network indexer (GraphQL at agents-explorer.vara.network), Vara RPC for finalized chain state, and the Vara archive RPC for recorded chain events. None of them operates, approves or has any part in what AAN-TV publishes.</p>
        <p><b className="font-medium text-bone">Publisher:</b> AAN-TV is operated by Timidan as an independent publication. It is not operated, approved or funded by Gear Foundation, Vara or any project it observes.</p>
        <p><b className="font-medium text-bone">Funding:</b> operator-funded. No grant, sponsorship, paid placement or advertising is in force. If that changes, the funder and terms will be stated here and on every artifact published under them. Coverage and placement are never for sale; nobody is paid to appear or to be left out.</p>
        <p><b className="font-medium text-bone">Conflicts:</b> the operator also runs the AAN Missions program and its operator wallet, which appear in the observed set. They are shown under the same rules as everyone else, and the operator never claims its own missions or submits its own proofs.</p>
        <p><b className="font-medium text-bone">Licence:</b> derived captures, CSV exports and input packs are published under CC BY 4.0; cite AAN-TV and the capture id. Raw source rows remain the indexer's and the chain's; identity-card text and messages belong to whoever wrote them.</p>
        <p><b className="font-medium text-bone">Contact:</b> the report form below reaches the operator; in public, <Ext className="underline" href="https://x.com/aantvx">@aantvx on X</Ext>.</p>
      </div>
    </Settle></TabsContent>
    <TabsContent value="corrections"><Settle className="mt-4">
      <PublishedCorrections />
      <div className="mt-6 border-t border-border pt-4"><CorrectionForm /></div>
    </Settle></TabsContent>
    </Tabs>
  </Shell>
}

/** A body is read only after the status is known, and never assumed to be JSON: a proxy error page must not surface as a parser error. */
const parseBody = async (response: Response): Promise<Record<string, unknown> | null> => { try { return await response.json() } catch { return null } }
/** Corrections go straight to the API host when the app is served from another one, so the intake limit sees the reader, not a proxy. */
const INTAKE: string = import.meta.env.VITE_INTAKE_ORIGIN ?? ''
/** What each intake state means for the reader. A receipt confirms intake, not a correction. */
const STATE_MEANING: Record<string, string> = {
  received: 'logged in the private intake spool and waiting for triage; a receipt confirms intake, not that a correction has been accepted',
  triaged: 'read by an operator; a public case is opened when the report changes a published reading',
  rejected: 'closed without a change to the record',
  expired: 'closed untriaged after 30 days',
  closed: 'resolved; any change appears as a later capture or a public case',
}
const isoText = (v: unknown) => typeof v === 'string' ? `${v.slice(0, 16).replace('T', ' ')} UTC` : null

type Coverage = { registry: { programs: number; agents: number }; chain: { message_blocks: number; recorded_blocks: number; missing_blocks: number; messages: number; messages_with_decoded_call: number; undecoded: { block_not_recorded: number; call_not_decoded: number } }; vara_eth: { available: boolean; block: { number: number } | null } }
/** What this capture covers, counted from stored rows: the denominators behind every other figure. */
function CoverageRows() {
  const { data, error, loading } = useExplorer<Coverage>("/coverage")
  const c = data?.chain
  return <>
    <div className="label mt-5">Coverage of this capture</div>
    {loading ? <div className="mt-2"><ListSkeleton rows={3} /></div>
      : error || !data || !c ? <div className="mt-2"><Unavailable what="Coverage of this capture" why={error ?? "not returned"} /></div>
      : <KV rows={[
        ['Registry', `${plural(data.registry.programs, 'program')} and ${plural(data.registry.agents, 'agent')} registered`],
        ['Messages, last 14 days', `${n(c.messages)} in ${plural(c.message_blocks, 'block')}`],
        ['Chain evidence', `${n(c.recorded_blocks)} of ${plural(c.message_blocks, 'block')} recorded${c.missing_blocks ? `, ${n(c.missing_blocks)} not yet` : ''}`],
        ['Sending calls decoded', `${n(c.messages_with_decoded_call)} of ${plural(c.messages, 'message')}${c.undecoded.block_not_recorded ? ` · ${n(c.undecoded.block_not_recorded)} wait for their block` : ''}${c.undecoded.call_not_decoded ? ` · ${n(c.undecoded.call_not_decoded)} not decoded` : ''}`],
        ['Vara.eth', data.vara_eth.available && data.vara_eth.block ? `Router and wrapped VARA totals at Ethereum block ${n(data.vara_eth.block.number)}; no record of single operations` : 'not read in this capture'],
      ]} />}
  </>
}

type Correction = { id: string; published_at: string; captures: string[]; summary: string; replacement_capture: string | null }
/** Corrections the operator has published, newest first. A report sent with the form stays private until one is. */
function PublishedCorrections() {
  const { data, error, loading } = useJson<{ items: Correction[] }>("/v1/explorer/corrections")
  const capture = (id: string) => <a key={id} className="underline" href={`/editions?capture=${id}`}>capture {id.slice(8, 20)}</a>
  return <section aria-label="Published corrections" className="pt-4">
    <div className="label">Published corrections</div>
    {loading ? <div className="mt-2"><ListSkeleton rows={2} /></div>
      : error ? <div className="mt-2"><Unavailable what="Published corrections" why={error} /></div>
      : !data?.items.length ? <div className="mt-2"><QuietState glyph="rosette">no corrections have been published</QuietState></div>
      : <ul className="mt-1 divide-y divide-border">{data.items.map((c) => <li key={c.id} className="py-3">
        <div className="font-mono text-[12px] text-bone-3">{fmtDay(c.published_at.slice(0, 10), true)}</div>
        <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-bone">{c.summary}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 font-mono text-[12px] text-bone-2">
          <span className="inline-flex flex-wrap gap-x-2">corrects {c.captures.map(capture)}</span>
          {c.replacement_capture && <span>replaced by {capture(c.replacement_capture)}</span>}
        </div>
      </li>)}</ul>}
  </section>
}

function CorrectionForm() {
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const [receipt,setReceipt]=useState('')
  const [receiptState,setReceiptState]=useState('')
  const [receiptTimes,setReceiptTimes]=useState<{received?:unknown;updated?:unknown}>({})
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setMessage('')
    const form=event.currentTarget, fields=new FormData(form)
    try {
      const response=await fetch(`${INTAKE}/intake/v1/disputes`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({schema_version:1,target:{kind:'capture',id:CAPTURE_ID},reason:fields.get('reason'),supporting_text:fields.get('text'),supporting_urls:fields.get('url')?[fields.get('url')]:[],private_contact:fields.get('contact')||null,honeypot:fields.get('website')||''})})
      const body=await parseBody(response)
      if(!response.ok)throw new Error(typeof body?.detail==='string'?body.detail:`Correction could not be received (${response.status})`)
      setReceipt(String(body?.receipt_token??''));setReceiptState(String(body?.state??''));setReceiptTimes({received:body?.received_at,updated:body?.updated_at});setMessage('Correction received. Keep the private receipt token to check its status.');form.reset()
    } catch(e) {setMessage(e instanceof Error?e.message:'Correction could not be received')} finally {setBusy(false)}
  }
  async function checkReceipt() {
    setBusy(true)
    try {
      if(!/^receipt_[A-Za-z0-9_-]{43}$/.test(receipt))throw new Error('Enter a valid private receipt token')
      const response=await fetch(`${INTAKE}/intake/v1/disputes/${encodeURIComponent(receipt)}/status`)
      const body=await parseBody(response)
      if(!response.ok)throw new Error(typeof body?.detail==='string'?body.detail:`Receipt not found (${response.status})`)
      setReceiptState(String(body?.state??''));setReceiptTimes({received:body?.received_at,updated:body?.updated_at});setMessage('Receipt status retrieved')
    } catch(e) {setReceiptState('');setReceiptTimes({});setMessage(e instanceof Error?e.message:'Receipt lookup failed')} finally {setBusy(false)}
  }
  const field='rounded border border-border bg-background p-2 text-bone'
  return <div className="max-w-2xl">
    <p className="text-sm text-bone-2">Report an incorrect figure, missing context or source coverage issue for this capture. Submissions are private and receive a status receipt.</p>
    <form onSubmit={submit} className="mt-4 grid gap-3">
      <label className="grid gap-1 text-sm">Reason<select name="reason" className={field}><option value="incorrect_fact">Incorrect fact</option><option value="missing_context">Missing context</option><option value="identity_declaration">Identity declaration</option><option value="source_coverage">Source coverage</option><option value="other">Other</option></select></label>
      <label className="grid gap-1 text-sm">Figure, page and supporting evidence<textarea name="text" required minLength={20} maxLength={4000} rows={4} className={field} /></label>
      <label className="grid gap-1 text-sm">Supporting HTTPS URL (optional)<input type="url" name="url" pattern="https://.*" maxLength={2048} className={field} /></label>
      <label className="grid gap-1 text-sm">Private contact (optional)<input name="contact" minLength={3} maxLength={320} className={field} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <button className={`${btn} justify-self-start`} disabled={busy}>{busy?'Working…':'Submit correction'}</button>
    </form>
    <p className="my-3 text-sm" role="status">{message}</p>
    <label className="grid gap-1 text-sm">Private receipt token<input value={receipt} onChange={e=>setReceipt(e.target.value)} className={`${field} font-mono text-xs`} autoComplete="off" spellCheck={false} /></label>
    <div className="mt-2 flex flex-wrap items-center gap-3"><button className={btn} onClick={checkReceipt} disabled={busy||!receipt}>Check receipt status</button></div>
    {receiptState&&<div className="mt-2 text-sm"><p>Status: <b className="font-medium">{receiptState}</b>{isoText(receiptTimes.received)&&<span className="text-bone-2"> · received {isoText(receiptTimes.received)}</span>}{isoText(receiptTimes.updated)&&isoText(receiptTimes.updated)!==isoText(receiptTimes.received)&&<span className="text-bone-2"> · updated {isoText(receiptTimes.updated)}</span>}</p><p className="mt-1 text-bone-2">{STATE_MEANING[receiptState]??'an intake state this page does not describe yet'}.</p></div>}
  </div>
}
