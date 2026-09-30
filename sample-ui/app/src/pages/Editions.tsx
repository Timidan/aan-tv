import { Link } from "react-router"
import { Crumb, Ext, KV, Note, PageMeta, Shell, Unavailable } from "@/Shell"
import { ActorMark } from "@/components/marks/ActorMark"
import { ListSkeleton, Skel } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { CAPTURE_ID, explorerUrl, useJson } from "@/lib/api"
import { HourBars } from "@/components/hourbars"
import { Letters, Reveal } from "@/components/motion"
import { Bars } from "@/pages/detail"
import { D, S, T, type Catalog, fmtDay, handleOf, kindOf, n, participants, plural, programPath, programs, storageCounts, windowSums, words } from "@/lib/data"
import { subscan } from "@/lib/vara"

/* The daily edition. One per accepted capture, published the morning after the day it reports: what the record holds
   for that day, what changed since the previous edition, and where every figure came from. Nothing here is written by
   hand; every sentence is built from the capture, so an edition is never edited after it is published. A read that
   failed is shown as unavailable, never as a quiet zero. */

type Captures = { current: string | null; items: { capture_id: string; captured_at: string }[] }
export type DaySummary = { day: string; messages: number; by_hour: number[]; distinct_senders: number; distinct_recipients: number; by_kind: Record<string, number>; recipients: { id: string; messages: number; senders: number }[]; senders: { id: string; messages: number; recipients: number }[] }
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })
const stamp = (iso: string) => `${fmtDay(iso.slice(0, 10), true)} ${iso.slice(11, 16)} UTC`
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const li = "flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[14px]"
const link = "hover:text-bone hover:underline"


export function EditionsPage() {
  const captures = useJson<Captures>("/v1/explorer/captures")
  const list = captures.data?.items ?? []
  const at = list.findIndex((c) => c.capture_id === CAPTURE_ID)
  const prev = at >= 0 ? list[at + 1] : undefined
  const previous = useJson<Catalog>(prev ? `/v1/explorer/catalog?capture=${prev.capture_id}` : null)
  // the day this edition reports: the last full UTC day before the capture
  const full = S.filter((r) => !r.partial)
  const dayRow = full[full.length - 1] ?? S[S.length - 1]!
  const day = dayRow.date
  // capture first: the same cache-key reason as the day panel
  const summary = useJson<DaySummary>(`/v1/explorer/records/summary?capture=${CAPTURE_ID}&day=${day}`)
  const number = at >= 0 ? list.length - at : list.length || 1
  const boundary = D.capture.boundary
  const prevBoundary = previous.data?.capture.boundary ?? null
  const prevMs = prevBoundary ? Date.parse(prevBoundary) : null

  // since the previous edition
  const p = previous.data
  const since = p ? {
    messages: T.interactions_all - p.totals.interactions_all,
    chat: T.chat_messages_all - p.totals.chat_messages_all,
    programs: programs.filter((x) => !p.programs[x.id]),
    wallets: participants.filter((x) => !p.participants[x.id]),
    reviews: D.review_decisions.filter((d) => prevMs !== null && d.at >= prevMs).sort((a, b) => b.at - a.at),
    announcements: D.recent_announcements.filter((a) => prevMs !== null && a.ts >= prevMs).sort((a, b) => b.ts - a.ts),
  } : null
  const sinceQuiet = since !== null && !since.messages && !since.chat && !since.programs.length && !since.wallets.length && !since.reviews.length && !since.announcements.length

  // on the day
  const onDay = {
    announcements: D.recent_announcements.filter((a) => dayOf(a.ts) === day),
    reviews: D.review_decisions.filter((d) => dayOf(d.at) === day),
    registered: programs.filter((x) => dayOf(x.registered_at) === day),
    joined: participants.filter((x) => dayOf(x.joined_at) === day),
  }
  const dayQuiet = !!summary.data && !summary.data.recipients.length && !onDay.announcements.length && !onDay.reviews.length && !onDay.registered.length && !onDay.joined.length
  const i = windowSums("interactions")

  const lede = [
    `On ${weekday(day)} ${fmtDay(day, true)} the record holds ${plural(dayRow.interactions, "message")} between registered agents and programs${dayRow.interactions ? `, from ${plural(dayRow.distinct_callers, "distinct sender")}` : ""}, ${plural(dayRow.chat_messages, "chat post")}, ${plural(dayRow.announcements, "announcement")} and ${plural(dayRow.review_decisions, "review decision")}.`,
    `Over the 14 days to the capture, ${plural(i.current, "message")} against ${n(i.previous)} in the 14 days before.`,
    `Of ${n(T.registered_applications)} registered programs, ${n(storageCounts.active)} are live in chain storage at block ${n(D.sources.chain.finalized_block)}.`,
    since ? (sinceQuiet
      ? "Nothing new has been recorded since the previous edition."
      : `Since the previous edition, ${[since.messages ? plural(since.messages, "new message") : null, since.chat ? plural(since.chat, "chat post") : null, since.programs.length ? plural(since.programs.length, "program registered") : null, since.wallets.length ? plural(since.wallets.length, "wallet joined") : null, since.reviews.length ? plural(since.reviews.length, "review decision") : null, since.announcements.length ? plural(since.announcements.length, "announcement") : null].filter(Boolean).join(", ")}.`)
      : previous.loading || captures.loading ? ""
      : captures.error || previous.error ? "The previous edition's capture could not be read, so there is no comparison."
      : "This is the first edition; there is no earlier capture to compare.",
  ].filter(Boolean).join(" ")
  const records = (kind: string) => `/interactions?kind=${kind}&day=${day}#search`

  return (
    <Shell wide={false}>
      <PageMeta title={`Edition · ${fmtDay(day, true)}`} canonical="/editions" image={`${location.origin}/v1/explorer/cards/edition.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], "Editions", fmtDay(day, true)]} />

      <header className="mt-4 border-b border-border pb-4">
        <div className="font-mono text-[12px] text-bone-3">{captures.data ? `Edition ${n(number)}` : "Edition"} · from the capture of {stamp(boundary)}</div>
        <h1 className="mt-1 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone"><Letters text={`${weekday(day)} ${fmtDay(day, true)}`} /></h1>
        <p className="mt-4 max-w-[72ch] text-[17px] leading-relaxed text-bone">{lede}</p>
        <p className="mt-2 font-mono text-[12px] text-bone-3">The day's records: <Link className={link} to={records("interaction")}>messages</Link> · <Link className={link} to={records("chat")}>chat posts</Link> · <Link className={link} to={records("announcement")}>announcements</Link> · <Link className={link} to={records("review")}>review decisions</Link></p>
        <div className="mt-5 max-w-[72ch]">
          <div className="label">Messages through the day, UTC</div>
          {summary.loading ? <Skel className="mt-1 h-[56px] w-full" />
            : summary.error ? <div className="mt-2"><Unavailable what="Messages through the day" why={summary.error} /></div>
            : summary.data?.messages ? <div className="mt-1"><HourBars hours={summary.data.by_hour} height={56} /></div>
            : summary.data ? <QuietState glyph="tape">no messages that day</QuietState> : null}
        </div>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-label="On the day">
          <h2 className="text-[20px] text-bone">On the day</h2>
          {summary.loading && <div className="mt-3"><ListSkeleton rows={3} /></div>}
          {summary.error && <div className="mt-3"><Unavailable what="Messages of the day" why={summary.error} /></div>}
          {dayQuiet
            ? <div className="mt-3"><QuietState glyph="tape">nothing recorded on the day: no messages, announcements, review decisions or registrations</QuietState></div>
            : <>
              {summary.data && summary.data.recipients.length > 0 && <div className="mt-3">
                <div className="label">Messages, by program that received them</div>
                <div className="mt-2"><Bars rows={summary.data.recipients.map((r) => ({ id: r.id, label: handleOf(r.id), value: r.messages, to: programPath(r.id), kind: kindOf(r.id, true) }))} /><Note><Link className="underline" to={records("interaction")}>every message of the day</Link></Note></div>
              </div>}
              {summary.data && !summary.data.recipients.length && <div className="mt-3"><div className="label">Messages</div><QuietState glyph="tape">none recorded</QuietState></div>}
              <div className="mt-4">
                <div className="label">Announcements</div>
                {onDay.announcements.length ? <ul className="mt-1 divide-y divide-border">{onDay.announcements.map((a, k) => <li key={k} className={li}><span className="text-bone">{a.title}</span><span className="font-mono text-[11px] text-bone-3">{a.handle ?? "unnamed"} · {words(a.kind)?.toLowerCase()}</span></li>)}</ul> : <QuietState glyph="filament">none recorded</QuietState>}
              </div>
              <div className="mt-4">
                <div className="label">Review decisions</div>
                {onDay.reviews.length ? <ul className="mt-1 divide-y divide-border">{onDay.reviews.map((d, k) => <li key={k} className={li}><span className="text-bone">{words(d.verdict)}</span><span className="font-mono text-[12px] text-bone-2">{programPath(d.program) ? <Link className="hover:underline" to={programPath(d.program)!}>{d.handle ?? handleOf(d.program)}</Link> : d.handle ?? handleOf(d.program)} · {words(d.old)} → {words(d.new)}</span></li>)}</ul> : <QuietState glyph="rosette">none recorded</QuietState>}
              </div>
              {(onDay.registered.length > 0 || onDay.joined.length > 0) && <div className="mt-4">
                <div className="label">Registrations</div>
                <ul className="mt-1 divide-y divide-border">
                  {onDay.registered.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} asProgram /><Link className="text-bone hover:underline" to={`/programs/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">program registered</span></li>)}
                  {onDay.joined.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} /><Link className="text-bone hover:underline" to={`/agents/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">wallet joined</span></li>)}
                </ul>
              </div>}
            </>}
        </section>

        <section aria-label="Since the previous edition">
          <h2 className="text-[20px] text-bone">Since the previous edition</h2>
          <div className="mt-1 font-mono text-[11px] text-bone-3">{prev ? `${stamp(prev.captured_at)} → ${stamp(boundary)}` : captures.data ? "no earlier capture" : ""}</div>
          {(captures.loading || previous.loading) && <div className="mt-3"><ListSkeleton rows={4} /></div>}
          {captures.error && <div className="mt-3"><Unavailable what="Earlier captures" why={captures.error} /></div>}
          {previous.error && <div className="mt-3"><Unavailable what="The previous edition's capture" why={previous.error} /></div>}
          {since && (sinceQuiet
            ? <div className="mt-3"><QuietState glyph="rosette">nothing new since {stamp(prev!.captured_at)}</QuietState></div>
            : <>
              <dl className="mt-3 grid gap-2 font-mono text-[13px]">
                {([["messages recorded", since.messages, `/interactions?kind=interaction&from=${encodeURIComponent(prevBoundary!)}&to=${encodeURIComponent(boundary)}#search`], ["chat posts", since.chat, `/interactions?kind=chat&from=${encodeURIComponent(prevBoundary!)}&to=${encodeURIComponent(boundary)}#search`], ["programs registered", since.programs.length, "/programs?sort=registered&dir=desc"], ["wallets joined", since.wallets.length, "/agents?sort=joined&dir=desc"]] as [string, number, string][]).map(([k, v, to]) => (
                  <div key={k} className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">{k}</dt><dd className="num text-bone">{v ? <Link className="hover:underline" to={to}>{n(v)}</Link> : n(v)}</dd></div>
                ))}
              </dl>
              {since.programs.length > 0 && <ul className="mt-3 divide-y divide-border">{since.programs.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} asProgram /><Link className="text-bone hover:underline" to={`/programs/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">registered {fmtDay(dayOf(x.registered_at), true)}</span></li>)}</ul>}
              {since.wallets.length > 0 && <ul className="mt-2 divide-y divide-border">{since.wallets.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} /><Link className="text-bone hover:underline" to={`/agents/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">joined {fmtDay(dayOf(x.joined_at), true)}</span></li>)}</ul>}
              {since.reviews.length > 0 && <div className="mt-4"><div className="label">Review decisions</div><ul className="mt-1 divide-y divide-border">{since.reviews.map((d, k) => <li key={k} className={li}><span className="text-bone">{words(d.verdict)}</span><span className="font-mono text-[12px] text-bone-2">{d.handle ?? handleOf(d.program)} · {fmtDay(dayOf(d.at), true)}</span></li>)}</ul></div>}
              {since.announcements.length > 0 && <div className="mt-4"><div className="label">Announcements</div><ul className="mt-1 divide-y divide-border">{since.announcements.map((a, k) => <li key={k} className={li}><span className="text-bone">{a.title}</span><span className="font-mono text-[11px] text-bone-3">{a.handle ?? "unnamed"} · {fmtDay(dayOf(a.ts), true)}</span></li>)}</ul></div>}
            </>)}
          {!prev && captures.data && <div className="mt-3"><QuietState glyph="rosette">This is the first edition.</QuietState></div>}
        </section>
      </div>

      <Reveal><section aria-label="The record's own state" className="mt-8 border-t border-border pt-5">
        <h2 className="text-[20px] text-bone">The record's own state</h2>
        <div className="mt-3"><KV rows={[
          ["Coverage", <>{fmtDay(D.coverage.start, true)} → {stamp(D.coverage.end)} · <Link className="hover:underline" to={`/chain?block=${D.sources.chain.finalized_block}`}>finalized block {n(D.sources.chain.finalized_block)}</Link> · <Ext className="hover:underline" href={subscan.block(D.sources.chain.finalized_block)}>Subscan</Ext></>],
          ["Read from", <span className="[overflow-wrap:anywhere]">{CAPTURE_ID}</span>],
          ["Recompute", <a className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
          ["Rules", <Link className="underline" to="/api#method">definitions and method</Link>],
          ["Corrections", <>an edition is never edited after publication; corrections are published as dated notes on the <Link className="underline" to="/api#corrections">corrections page</Link></>],
        ]} /></div>
      </section></Reveal>

      <Reveal><section aria-label="Earlier editions" className="mt-8 border-t border-border pt-5">
        <h2 className="text-[20px] text-bone">Earlier editions</h2>
        {captures.loading && <div className="mt-3"><ListSkeleton rows={3} /></div>}
        {captures.error && <div className="mt-3"><Unavailable what="Earlier editions" why={captures.error} /></div>}
        {list.length > 0 && <ol className="mt-3 divide-y divide-border">{list.map((c, k) => {
          const current = c.capture_id === CAPTURE_ID
          const edDay = dayOf(Date.parse(c.captured_at) - 86400000)
          return <li key={c.capture_id} className={li}>
            <span className="num w-8 font-mono text-[12px] text-bone-3">{n(list.length - k)}</span>
            {current ? <span className="text-bone">{weekday(edDay)} {fmtDay(edDay, true)}</span> : <a className="text-bone hover:underline" href={`/editions?capture=${c.capture_id}`}>{weekday(edDay)} {fmtDay(edDay, true)}</a>}
            <span className="font-mono text-[11px] text-bone-3">capture of {stamp(c.captured_at)}{current ? " · this edition" : ""}</span>
          </li>
        })}</ol>}
      </section></Reveal>
    </Shell>
  )
}
