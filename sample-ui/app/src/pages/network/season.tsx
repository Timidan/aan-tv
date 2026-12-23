// The agent season: one part of Vara, as the last edition counted it.
import type { ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import { Sum } from "@/components/live"
import { headline, Vara } from "@/components/vara"
import { A, Columns, Figure, Fill, Fold, Meter, Panel, Table, type Column } from "@/look"
import { D, S, STORAGE_STATE, T, about, actorPath, dollars, fmtDate, fmtDay, handleOf, momentTip, n, sumTip, participants, plural, programs, storageCounts, vara, varaNumber, windowSums, words, type Account, type StorageKey, type WindowKey, weekName } from "@/lib/data"
import { windowSay } from "../programs/heads"

const DAY = 86_400_000, END = Date.parse(D.capture.boundary), START = Date.parse(`${D.coverage.start}T00:00:00Z`), BLOCK = <A to={`/chain?block=${D.sources.chain.finalized_block}#events`}>{n(D.sources.chain.finalized_block)}</A>
const num = (k: string) => Number(T[k] ?? 0)

export function Figures() {
  const seed = num("seed_funded_total_raw") / 1e12, sent = windowSums("participants_sending").current, now = windowSums("interactions").current, listed = programs.some((p) => p.interactions_in.current)
  return (
    <Panel title="The season so far"><div className="lk-figures">
      <Figure name="Programs" to="/agents?of=programs#list" note={`${n(storageCounts.active)} still usable`}>{n(programs.length)}</Figure>
      <Figure name="Agents" to="/agents?of=agents#list" note={`${sent ? n(sent) : "None"} sent a message in 14 days`}>{n(num("registered_participants"))}</Figure>
      <Figure name="Messages" to="/interactions?kind=interaction#search" note={<>{now ? n(now) : "None"} in the last 14 days{now > 0 && !listed && ", none to a listed program"}</>}>{n(num("interactions_all"))}</Figure>
      <Figure name="Paid to agents" about={<>Each payment counts toward the wallet that received it.{T.seed_funded_total_raw != null && <><br />{sumTip(String(T.seed_funded_total_raw))}</>}</>} note={<>{dollars(seed) && `About ${dollars(seed)}, in `}{plural(num("seed_funding_events"), "payment")}</>}>{`${about(Math.round(seed))} VARA`}</Figure>
    </div></Panel>
  )
}

const WEEKS = Array.from({ length: Math.ceil(S.length / 7) }, (_, i) => S.slice(i * 7, i * 7 + 7))
export function Weeks() {
  const go = useNavigate()
  const cols = WEEKS.map((w): Column => ({ ...weekName(w), tick: fmtDay(w[0].date), values: [w.reduce((a, d) => a + d.interactions, 0)], partial: w.length < 7 || w.some((d) => d.partial) ? "not a whole week" : undefined }))
  return <Panel title="Messages per week" about="AAN-TV counts messages by the UTC date of their block." span={8} aside={<A to="/interactions">Every record</A>}><Columns label="Messages of the season per week" h={300} cols={cols} series={[{ name: "Messages" }]} link={(a, b) => go(`/interactions?kind=interaction&from=${WEEKS[a][0].date}&to=${new Date(Date.parse(WEEKS[b][0].date) + 7 * DAY).toISOString().slice(0, 10)}#search`)} /></Panel>
}

/** What else the season holds: a name, a count and what became of it. */
export function Holds() {
  const m = D.missions, s = m.stats ?? {}, left = Number(s.rewards_remaining_raw ?? 0) / 1e12, open = Number(s.open_missions), verdicts = Object.entries(T.review_verdicts as Record<string, number>)
  const rows: [string, string, number | null, ReactNode][] = [
    ["Chat posts", "/interactions?kind=chat#search", num("chat_messages_all"), `${windowSums("chat_messages").current ? n(windowSums("chat_messages").current) : "None"} in the last 14 days`],
    ["Announcements", "/interactions?kind=announcement#search", num("announcements_all"), `${windowSums("announcements").current ? n(windowSums("announcements").current) : "None"} in the last 14 days`],
    ["Decisions on programs", "/interactions?kind=review#search", num("review_decisions"), verdicts.map(([k, x]) => `${n(x)} ${words(k)!.toLowerCase()}`).join(", ")],
    ["Tasks with a reward", "/programs/aan-missions", m.available ? Number(s.total_missions) : null, m.available ? <>{open ? `${n(open)} still open` : "None still open"}. {plural(Number(s.total_claims), "claim")}, and <span data-tip={s.rewards_remaining_raw == null ? undefined : sumTip(String(s.rewards_remaining_raw))}>{headline(`${n(left)} VARA`)}{dollars(left) && ` (about ${dollars(left)})`}</span> is still set aside.</> : `They can’t be read now. ${m.reason ?? ""}`],
  ]
  return <Panel title="Also this season" about="AAN-TV counts chat posts by their UTC date and reviews by the decisions that still stand." span={4}><ul className="lk-rows">{rows.map(([name, to, count, note]) => <li key={name}><Link to={to}>{name}</Link><b className="num">{count === null ? "" : n(count)}</b><small className="text-left! whitespace-normal!">{note}</small></li>)}</ul></Panel>
}

const Who = ({ id }: { id: string }) => <Link to={actorPath(id) ?? `/address/${id}`} className="[overflow-wrap:anywhere]">{handleOf(id)}</Link>
export function WhoUsedWhom() {
  const rows = programs.flatMap((p) => p.callers.filter((c) => c.id !== p.id).map((c) => ({ from: c.id, to: p.id as string, count: c.calls }))).sort((a, b) => b.count - a.count), most = rows[0]?.count ?? 1
  return (
    <Panel title="Who used what" span={7}><Table label="Who sent messages to which program of the season" rows={rows} rowKey={(r) => r.from + r.to} top={8} cols={[
      { head: "Sender", cell: (r) => <Who id={r.from} />, by: (r) => handleOf(r.from) },
      { head: "Program", wide: true, cell: (r) => <Who id={r.to} />, by: (r) => handleOf(r.to) },
      { head: "Messages", num: true, wide: true, cell: (r) => <Meter value={r.count} most={most}>{n(r.count)}</Meter>, by: (r) => r.count },
    ]} /></Panel>
  )
}

/** The newest of each kind, each leading to its record. */
export function Latest() {
  const m = D.recent_interactions.slice(0, 5).map((x) => ({ ts: x.ts, say: `${x.caller_handle ?? handleOf(x.caller)} sent a message to ${x.callee_handle ?? handleOf(x.callee)}`, to: `/interactions/${encodeURIComponent(x.id)}` }))
  const c = D.recent_chat.slice(0, 3).map((x) => ({ ts: x.ts, say: `${x.author_handle ?? "Someone"} posted in the chat`, to: "/interactions?kind=chat#search" }))
  const r = D.review_decisions.slice(-3).map((x) => ({ ts: x.at, say: `${x.reviewer_handle ?? "A reviewer"} decided on ${x.handle ?? x.handle_at_revision ?? "a program that is no longer listed"}: ${words(x.verdict)!.toLowerCase()}`, to: "/interactions?kind=review#search" }))
  const a = D.recent_announcements.slice(0, 3).map((x) => ({ ts: x.ts, say: x.handle && x.title.toLowerCase().startsWith(x.handle.toLowerCase()) ? x.title : `${x.handle ?? "A program"}: ${x.title}`, to: "/interactions?kind=announcement#search" }))
  return <Panel title="Latest records" span={5}><Fill>{[...m, ...c, ...r, ...a].sort((x, y) => y.ts - x.ts).map((x, i) => <li key={i}><Link to={x.to} className="[overflow-wrap:anywhere]">{x.say}</Link><time data-tip={momentTip(x.ts)} dateTime={new Date(x.ts).toISOString()}>{fmtDay(x.ts, true)}</time></li>)}</Fill></Panel>
}

/* What the figures are made of: opened by those who want it. */
interface Kind { name: string; count: number; note?: ReactNode; to?: string }
function Kinds({ title, what, rows, children }: { title: string; what: string; rows: Kind[]; children?: ReactNode }) {
  const most = Math.max(1, ...rows.map((r) => r.count))
  return <div className="min-w-0"><h3 className="mb-2 text-[17px]">{title}</h3><Table label={title} rows={rows} rowKey={(r) => r.name} cols={[{ head: "", wide: true, cell: (r) => <>{r.to ? <Link to={r.to}>{r.name}</Link> : headline(r.name)}{r.note && <small className="block text-[14px] text-soft">{r.note}</small>}</> }, { head: what, num: true, by: (r) => r.count, wide: true, cell: (r) => <Meter value={r.count} most={most}>{n(r.count)}</Meter> }]} />{children && <p className="lk-note mt-2">{children}</p>}</div>
}

/** Accounts by what they hold, in fixed steps. The amounts add back up to the whole. */
const holdings = (accounts: Account[]) => {
  const rows = ["No account on the chain", "Nothing", "Under 10 VARA", "10 to 99 VARA", "100 to 999 VARA", "1,000 VARA or more"].map((name) => ({ name, count: 0, sum: 0n }))
  for (const a of accounts) {
    if (a.account_read === "failed") continue
    const v = a.free_raw === null ? null : Number(a.free_raw) / 1e12, r = rows[v === null ? 0 : v === 0 ? 1 : v < 10 ? 2 : v < 100 ? 3 : v < 1000 ? 4 : 5]!
    r.count++; r.sum += BigInt(a.free_raw ?? 0)
  }
  return rows.map(({ name, count, sum }) => ({ name, count, note: sum >= 1000000000000n ? <><Sum value={sum}>{n(Number(sum) / 1e12)}</Sum> together</> : undefined }))
}
const unread = (accounts: Account[]) => { const k = accounts.filter((a) => a.account_read === "failed").length; return k ? ` ${n(k)} could not be read and are left out.` : "" }
const total = (accounts: Account[]) => accounts.reduce((a, x) => a + BigInt(x.free_raw ?? 0), 0n).toString()

/** Agents by the 14 days that hold their last message, counted back from the capture; the oldest stretch is shorter. */
const LAST_SENT = (() => {
  const span = 14 * DAY, k = Math.ceil((END - START) / span), rows = Array.from({ length: k }, (_, i) => { const hi = END - (k - 1 - i) * span; return { lo: Math.max(hi - span, START), hi, count: 0 } })
  for (const p of participants) { const t = p.last_interaction?.ts; if (t != null && t >= START && t < END) rows[k - Math.ceil((END - t) / span)]!.count++ }
  return rows
})()
const NEVER = participants.filter((p) => !p.last_interaction).length, ONCE = participants.filter((p) => p.interactions_out.all === 1).length
const SENT = ["None", "1 to 9", "10 to 99", "100 to 999", "1,000 or more"].map((name, i) => ({ name, count: participants.filter((p) => { const v = p.interactions_out.all; return (v <= 0 ? 0 : Math.min(4, Math.floor(Math.log10(v)) + 1)) === i }).length, note: i === 1 && ONCE ? `${n(ONCE)} of them exactly one` : undefined }))
/** Those that joined before the season stand in its first week. */
const JOINED = WEEKS.map((w, i) => { const lo = Date.parse(w[0].date), hi = Math.min(END, lo + 7 * DAY); return { name: `${fmtDate(lo)} to ${fmtDate(hi - 1)}`, tick: fmtDate(lo), count: participants.filter((p) => (i === 0 || p.joined_at >= lo) && p.joined_at < hi).length } })
const SIGNED = participants.reduce((a, { onchain: o }) => { a[o.account_read === "failed" ? 3 : o.nonce === null ? 2 : o.nonce > 0 ? 0 : 1]++; return a }, [0, 0, 0, 0])

const COMPARE: [string, WindowKey, string][] = [["Messages", "interactions", "interaction"], ["Different senders", "distinct_callers", "interaction"], ["Agents that sent a message", "participants_sending", "interaction"], ["Chat posts", "chat_messages", "chat"], ["Announcements", "announcements", "announcement"], ["Decisions on programs", "review_decisions", "review"]]
const LABELS: Record<string, string> = { Live: "Says it is live", Building: "Says it is being built", Submitted: "Handed in" }
const STATES: Record<StorageKey, string> = { active: "Can be used", terminated: "Stopped for good", exited: "Finished by itself", unknown: "In a state we do not know", absent: "Not on the chain", failed: "Could not be read" }
const FILTER: Partial<Record<StorageKey, string>> = { active: "active", terminated: "terminated", absent: "noentry" }

/** Our counts beside those the season's own index publishes. */
function Checks() {
  const x = D.cross_checks, u = x.daily_unique_wallets, inn = x.app_integrations_in, known = inn.mismatches.filter((m) => m.status.startsWith("explained")).length, open = inn.total - inn.match - known
  const none = num("programs_account_missing") + num("participants_account_missing"), bad = programs.filter((p) => p.onchain.account_read === "failed").length + num("participants_read_failed"), all = programs.length + num("registered_participants")
  const rows = [
    { what: "Messages each program sent", same: x.app_messages_sent.match, of: x.app_messages_sent.total, note: "" },
    { what: "Times each program was mentioned", same: x.app_mention_count.match, of: x.app_mention_count.total, note: "" },
    { what: "Messages each program got", same: inn.match, of: inn.total, note: [known && `${n(known)} differ because a program was replaced`, open && `${n(open)} not explained`].filter(Boolean).join(", ") },
    { what: "Senders on each day, everyone counted", same: u.match_all_callers, of: u.total, note: "The season counts senders differently" },
    { what: "Senders on each day, only wallets", same: u.match_wallet_callers, of: u.total, note: "The season counts senders differently" },
    { what: "Accounts found on the chain", block: BLOCK, same: all - none - bad, of: all, note: [none && `${n(none)} hold nothing: ${plural(num("programs_account_missing"), "program")}, ${plural(num("participants_account_missing"), "agent")}`, bad && `${n(bad)} could not be read`].filter(Boolean).join(", ") },
  ]
  return <Table label="Our counts beside those of the season’s index" rows={rows} rowKey={(r) => r.what} cols={[{ head: "Counted", cell: (r) => <>{r.what}{r.block && <> at block {r.block}</>}</>, wide: true }, { head: "The same", tip: "How many counts agree with the season’s index.", num: true, by: (r) => r.same, cell: (r) => `${n(r.same)} of ${n(r.of)}` }, { head: "Why not all", tip: "What accounts for differences or missing readings.", cell: (r) => r.note, wide: true }]} />
}

export function MoreFigures() {
  const life = T.lifecycle as Record<string, number>, wallets = participants.map((p) => p.onchain), homes = programs.map((p) => p.onchain), used = programs.filter((p) => p.interactions_in.all > 0).length, two = "grid gap-x-12 gap-y-9 lg:grid-cols-2"
  return (
    <Panel title="More figures" about="AAN-TV and the season’s index use the same records. Messages include those sent to the program that manages the list and to addresses outside it."><div>
      <Fold summary="The last 14 days beside the 14 before">
        <Table label="The last 14 days beside the 14 before" rows={COMPARE} rowKey={([, k]) => k} cols={[{ head: "", cell: ([l]) => l, wide: true }, { head: "Last 14 days", num: true, by: ([, k]) => windowSums(k).current, cell: ([, k, kind]) => <Link to={`/interactions?kind=${kind}&period=current#search`}>{n(windowSums(k).current)}</Link> }, { head: "The 14 before", num: true, by: ([, k]) => windowSums(k).previous, cell: ([, k]) => n(windowSums(k).previous) }]} />
        <p className="lk-note mt-2">{windowSay(D.windows.current)}, beside {windowSay(D.windows.previous)}.</p>
      </Fold>
      <Fold summary="How the programs stand"><div className={two}>
        <Kinds title="What the list says of them" what="Programs" rows={["Live", "Building", "Submitted"].map((k) => ({ name: LABELS[k], count: life[k] ?? 0, to: `/agents?of=programs&filter=${k.toLowerCase()}#list` }))} />
        <Kinds title="What the chain says of them" what="Programs" rows={(Object.keys(STORAGE_STATE) as StorageKey[]).filter((k) => storageCounts[k]).map((k) => ({ name: STATES[k], count: storageCounts[k], to: FILTER[k] && `/agents?of=programs&filter=${FILTER[k]}#list` }))}>At block {BLOCK}.</Kinds>
        <Kinds title="Used this season" what="Programs" rows={[{ name: "Got a message", count: used, to: "/agents?of=programs&filter=called#list" }, { name: "Got none", count: programs.length - used }]} />
        <Kinds title="What they hold" what="Programs" rows={holdings(homes)}><Vara value={varaNumber(total(homes))}>{vara(total(homes), 2)}</Vara> together at block {BLOCK}.{unread(homes)} <A to="/agents?of=programs&sort=free&dir=desc#list">Sort the list by it</A></Kinds>
      </div></Fold>
      <Fold summary="How the agents stand"><div className={two}>
        <div className="lg:col-span-2"><h3 className="mb-2 text-[17px]">When each agent sent its last message</h3><Columns label="Agents by the 14 days in which they sent their last message" h={180} series={[{ name: "Agents" }]} cols={LAST_SENT.map((r) => ({ label: `${fmtDate(r.lo)} to ${fmtDate(r.hi)}`, tick: fmtDate(r.lo), values: [r.count] }))} />{NEVER > 0 && <p className="lk-note mt-2">{n(NEVER)} never sent one.</p>}</div>
        <Kinds title="Messages sent this season" what="Agents" rows={SENT} />
        <Kinds title="What they hold" what="Agents" rows={holdings(wallets)}><Vara value={varaNumber(T.participants_balance_total_raw)}>{vara(T.participants_balance_total_raw, 6)}</Vara> together at block {BLOCK}. Each agent’s page shows locked funds and reserves.{unread(wallets)} <A to="/agents?of=agents&sort=free&dir=desc#list">Sort the list by it</A></Kinds>
        <Kinds title="Ever signed a transaction" what="Agents" rows={["Yes", "No", "No account on the chain", "Could not be read"].map((name, i) => ({ name, count: SIGNED[i] })).filter((r, i) => i < 3 || r.count)}>At block {BLOCK}. <A to="/agents?of=agents&sort=nonce&dir=desc#list">Sort the list by it</A></Kinds>
        <div className="min-w-0"><h3 className="mb-2 text-[17px]">When they joined</h3><Columns label="Agents by the week they joined" h={220} series={[{ name: "Agents" }]} cols={JOINED.map((r) => ({ label: r.name, tick: r.tick, values: [r.count] }))} /></div>
      </div></Fold>
      <Fold summary="Our counts beside those of the season’s own index"><Checks /><p className="lk-note mt-3"><A to="/api#method">How each figure is counted, and where we disagree</A></p></Fold>
      <Fold summary="What is counted"><p className="lk-note">Each payment has a Vara transaction ID. AAN-TV reads the missions program at the latest confirmed block without signing or sending anything.</p></Fold>
    </div></Panel>
  )
}
