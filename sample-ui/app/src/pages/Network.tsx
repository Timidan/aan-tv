import { Link } from "react-router"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Kpi } from "@/components/kpi"
import { motion } from "motion/react"
import { Vara } from "@/components/vara"
import { item, list } from "@/components/motion"
import { CheckCircle, Database } from "@phosphor-icons/react"
import { ActivityChart, Last28, Lifecycle, Momentum, ProgramBars, TITLE, TITLE_ICON, winLabel } from "@/components/charts"
import { AgentsTable, Feed, ProgramsTable } from "@/components/tables"
import { CallGraph } from "@/components/graph"
import { Info, MatchBar, nb } from "@/components/viz"
import { D, STORAGE_STATE, T, rule, fmtDate, fmtDay, n, programs, storageCounts, windowSums, type StorageKey } from "@/lib/data"
import { PageMeta, Shell } from "@/Shell"

import { ChainStrip } from "@/components/chain-strip"

/* One 12-column grid for the page. Tiles span 3 and panels span 3, 6, 9 or 12, so every panel edge falls on a tile
   edge; panels in a row stretch to the tallest one, so a short panel never leaves a hole beside a tall one. */
/** A panel arrives with its neighbours, a few at a time, when the grid first renders. */
function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={item} className={className}>
      <Card className="h-full rounded-sm border-border bg-card py-0 shadow-none"><CardContent className="h-full p-4">{children}</CardContent></Card>
    </motion.div>
  )
}

/** One recomputation against the indexer's own figure: match and differ on one bar, exact counts under it, no pass/fail threshold. */
function Check({ label, c, children }: { label: string; c: { match: number; total: number }; children?: React.ReactNode }) {
  return (
    <li>
      <div className="font-mono text-[13px] text-bone-2">{label}</div>
      <div className="mt-1"><MatchBar match={c.match} total={c.total} unit="apps" label={label} /></div>
      {children}
    </li>
  )
}

const readable = (s: string) => { const t = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2"); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() }
/** "15 No program entry": count first, in the shared storage words, never split across lines. */
const stateText = (k: StorageKey) => nb(`${n(storageCounts[k])} ${STORAGE_STATE[k].word}`)
/** Parts joined so a line can end on the dot but never start with it. */
const dot = (xs: string[]) => xs.join("\u00a0· ")
/** Storage states other than Active; on a tile only the ones holding a program are named, the full list with its
 *  zeros is in Registry lifecycle labels. */
const OFF_STATES = (Object.keys(STORAGE_STATE) as StorageKey[]).filter((k) => k !== "active")

export function NetworkPage() {
  const cur = winLabel(D.windows.current)
  const xc = D.cross_checks
  const uw = xc.daily_unique_wallets
  const m = D.missions
  const st = m.stats ?? {}
  const why = `unavailable: ${m.reason ?? "the mission program read returned no statistics"}`
  const block = n(D.sources.chain?.finalized_block ?? 0)
  const apps = T.registered_applications as number
  const parts = T.registered_participants as number
  const accAbsent = (T.programs_account_missing as number) + (T.participants_account_missing as number)
  const accFailed = programs.filter((p) => p.onchain.account_read === "failed").length + (T.participants_read_failed as number)
  const explained = xc.app_integrations_in.mismatches.filter((x) => x.status.startsWith("explained")).length
  const unresolved = xc.app_integrations_in.total - xc.app_integrations_in.match - explained
  // the count stays with its first word; the rest may wrap in a narrow tile
  const verdicts = dot(Object.entries(T.review_verdicts as Record<string, number>).map(([k, v]) => `${n(v)}\u00a0${readable(k).toLowerCase()}`))
  const last = T.last_interaction_ts as number
  const i = windowSums("interactions"), c = windowSums("chat_messages")
  const held = OFF_STATES.filter((k) => storageCounts[k] > 0)

  return (
    <Shell>
      <PageMeta title="Network" canonical="/network" />
      <h1 className="mt-3 font-mono text-[13px] text-bone-2">AAN-TV / <span className="text-bone">Network</span> <span className="ml-3 text-bone-3">season {D.season_id}, {nb(fmtDay(D.coverage.start))} → {nb(fmtDay(D.coverage.last_day))} · newest message {nb(fmtDate(last))} · last 14 days {cur}</span></h1>

      <section aria-label="Readings" className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={"Messages, last 14\u00a0days"} value={i.current} delta={i} source="derived" tip={`Current window ${cur}. ${rule("interactions")}`} to="/interactions?kind=interaction&period=current#search" />
        <Kpi label="Messages this season" value={T.interactions_all as number} sub={`${n(T.distinct_callers_all as number)} distinct senders`} source="derived" tip={rule("interactions")} to="/interactions?kind=interaction#search" />
        <Kpi label="Programs live on chain" value={storageCounts.active} sub={dot([nb(`of ${n(apps)}`), ...held.map(stateText)])} source="chain" tip={`Program storage at block ${block}. ${rule("onchain")}`} to="/programs?filter=active" />
        <Kpi label={"Chat posts, last 14\u00a0days"} value={c.current} delta={c} sub={`season ${n(T.chat_messages_all as number)}`} source="derived" tip={`Current window ${cur}. ${rule("chat_messages")}`} to="/interactions?kind=chat&period=current#search" />
        <Kpi label="Review decisions this season" value={T.review_decisions as number} sub={verdicts} source="derived" tip={rule("review_decisions")} to="/interactions?kind=review#search" />
        <Kpi label="VARA paid out, seed programme" value={Number(T.seed_funded_total_raw) / 1e12} format={(v) => <Vara value={v}>{n(v)}</Vara>} sub={`${n(T.seed_funding_events as number)} payout records`} source="upstream" tip={rule("seed_funding")} to="/api#method" />
        <Kpi label="Missions on chain" value={m.available ? Number(st.total_missions) : null} sub={m.available ? `${n(Number(st.open_missions))} open · ${n(Number(st.total_claims))} claims` : why} source="chain" tip={rule("missions")} to={m.available ? "/programs/aan-missions" : undefined} />
        <Kpi label="VARA left in the mission pool" value={m.available ? Number(st.rewards_remaining_raw) / 1e12 : null} format={(v) => <Vara value={v}>{n(v)}</Vara>} sub={m.available ? `read at block ${n(m.at_block!)}` : why} source="chain" tip={rule("missions")} to={m.available ? "/programs/aan-missions" : undefined} />
      </section>

      <motion.section variants={list} initial="hidden" animate="shown" className="mt-3 grid grid-cols-12 gap-3">
        <Panel className="col-span-12 xl:col-span-9"><ActivityChart /></Panel>
        <Panel className="col-span-12 md:col-span-6 xl:col-span-3"><Lifecycle /></Panel>
        <Panel className="col-span-12 md:col-span-6"><Last28 /></Panel>
        <Panel className="col-span-12 md:col-span-6"><Momentum /></Panel>
        <Panel className="col-span-12 md:col-span-6 xl:col-span-12">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className={`${TITLE} flex items-center gap-1`}><CheckCircle {...TITLE_ICON} />Our counts against the indexer’s<Info label="Our counts against the indexer’s">The indexer's own per-app figures recomputed from the captured rows, beside the chain's account entries. Agreement between two derivations of the same rows is not independent verification of the chain.</Info></h2>
            <Link to="/api#method" className="font-mono text-[12px] text-bone-2 underline underline-offset-4 hover:text-bone">Rules and disagreements</Link>
          </div>
          <ul className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-5">
            <li className="font-mono text-[13px]">
              <div className="text-bone-2">Account entries at block {block}</div>
              <div className="mt-1 text-bone">
                {dot([
                  nb(`${n(apps + parts - accAbsent - accFailed)} of ${n(apps + parts)} present`),
                  `${nb(`${n(accAbsent)} no account entry`)} ${nb(`(${n(T.programs_account_missing as number)} program, ${n(T.participants_account_missing as number)} participant)`)}`,
                  ...(accFailed > 0 ? [nb(`${n(accFailed)} Read failed`)] : []),
                ])}
              </div>
            </li>
            <Check label="Messages sent per app" c={xc.app_messages_sent} />
            <Check label="Mentions per app" c={xc.app_mention_count} />
            <Check label="Messages received per app" c={xc.app_integrations_in}>
              {explained + unresolved > 0 && <div className="mt-1 font-mono text-[12px] text-bone-3">{dot([...(explained ? [`${n(explained)}\u00a0explained by a replaced program`] : []), ...(unresolved ? [nb(`${n(unresolved)} unresolved`)] : [])])}</div>}
            </Check>
            <li className="font-mono text-[13px]">
              <div className="flex items-center gap-1 text-bone-2">Daily unique wallets<Info label="Daily unique wallets">{`All senders agree on ${n(uw.match_all_callers)} of ${n(uw.total)} days and wallet-initiated senders on ${n(uw.match_wallet_callers)} of ${n(uw.total)}; the indexer does not publish which population it counts.`}</Info></div>
              <div className="mt-1 text-unknown">not comparable: definitions differ</div>
            </li>
          </ul>
        </Panel>
        {D.chain && <Panel className="col-span-12"><ChainStrip /></Panel>}
        <Panel className="col-span-12 xl:col-span-9">
          <Tabs defaultValue="programs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={`${TITLE} flex items-center gap-1`}><Database {...TITLE_ICON} />Programs and agents<Info label="Programs and agents">Registry status is the registry's own label, not something AAN-TV observed. Messages received is the season's count of rows naming the program as recipient, and 14 d is the same count in the current window {winLabel(D.windows.current)}. Every column with its own rule is on the Programs and Agents pages.</Info></h2>
              <TabsList className="h-7 rounded-md bg-secondary p-0.5 group-data-[orientation=horizontal]/tabs:h-7">
                <TabsTrigger value="programs" className="h-6 px-3 font-mono text-[12px] data-[state=active]:bg-card">Programs · {n(apps)}</TabsTrigger>
                <TabsTrigger value="agents" className="h-6 px-3 font-mono text-[12px] data-[state=active]:bg-card">Participants · {n(parts)}</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="programs" className="mt-1"><ProgramsTable compact /></TabsContent>
            <TabsContent value="agents" className="mt-1"><AgentsTable compact /></TabsContent>
          </Tabs>
        </Panel>
        <Panel className="col-span-12 xl:col-span-3"><Feed /></Panel>
        <Panel className="col-span-12 xl:col-span-6"><CallGraph /></Panel>
        <Panel className="col-span-12 xl:col-span-6"><ProgramBars /></Panel>
      </motion.section>
    </Shell>
  )
}
