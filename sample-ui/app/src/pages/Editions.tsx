import { Link } from "react-router"
import { Crumb, Ext, KV, Note, PageMeta, Shell, status } from "@/Shell"
import { ActorMark } from "@/components/marks/ActorMark"
import { ListSkeleton } from "@/components/skeleton"
import { CAPTURE_ID, explorerUrl, useExplorer, useJson, type RecordPage } from "@/lib/api"
import { D, S, T, type Catalog, fmtDay, handleOf, n, participants, plural, programPath, programs, storageCounts, windowSums, words } from "@/lib/data"
import { subscan } from "@/lib/vara"

/* The daily edition. One per accepted capture, published the morning after the day it reports: what the record holds
   for that day, what changed since the previous edition, and where every figure came from. Nothing here is written by
   hand; every sentence is built from the capture, so an edition is never edited after it is published. */

type Captures = { current: string | null; items: { capture_id: string; captured_at: string }[] }
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })
const stamp = (iso: string) => `${fmtDay(iso.slice(0, 10), true)} ${iso.slice(11, 16)} UTC`
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const li = "flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[14px]"

function Cell({ v, l }: { v: React.ReactNode; l: string }) {
  return <div className="px-4 py-3"><div className="num font-display text-[32px] leading-none text-bone">{v}</div><div className="mt-1 font-mono text-[11px] leading-tight text-bone-3">{l}</div></div>
}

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
  const messages = useExplorer<RecordPage>(`/records?kind=interaction&day=${day}&limit=200`)
  const number = at >= 0 ? list.length - at : list.length || 1
  const boundary = D.capture.boundary
  const prevBoundary = previous.data?.capture.boundary ?? null
  const prevMs = prevBoundary ? Date.parse(prevBoundary) : null
  const st = status()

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

  // on the day
  const onDay = {
    announcements: D.recent_announcements.filter((a) => dayOf(a.ts) === day),
    reviews: D.review_decisions.filter((d) => dayOf(d.at) === day),
    registered: programs.filter((x) => dayOf(x.registered_at) === day),
    joined: participants.filter((x) => dayOf(x.joined_at) === day),
  }
  const byRecipient = (() => {
    const m = new Map<string, { id: string; count: number; senders: Set<string> }>()
    for (const r of messages.data?.items ?? []) {
      const id = String(r.recipient), e = m.get(id) ?? { id, count: 0, senders: new Set<string>() }
      e.count++; e.senders.add(String(r.actor)); m.set(id, e)
    }
    return [...m.values()].sort((a, b) => handleOf(a.id).localeCompare(handleOf(b.id)))
  })()
  const i = windowSums("interactions")

  const lede = [
    `On ${weekday(day)} ${fmtDay(day, true)} the record holds ${plural(dayRow.interactions, "message")} between registered agents and programs${dayRow.interactions ? `, from ${plural(dayRow.distinct_callers, "distinct sender")}` : ""}, ${plural(dayRow.chat_messages, "chat post")}, ${plural(dayRow.announcements, "announcement")} and ${plural(dayRow.review_decisions, "review decision")}.`,
    `Over the 14 days to the capture, ${plural(i.current, "message")} against ${n(i.previous)} in the 14 days before.`,
    `Of ${n(T.registered_applications)} registered programs, ${n(storageCounts.active)} are live in chain storage at block ${n(D.sources.chain.finalized_block)}.`,
    since ? (since.messages || since.programs.length || since.wallets.length || since.reviews.length || since.announcements.length
      ? `Since the previous edition, ${[since.messages ? plural(since.messages, "new message") : null, since.programs.length ? plural(since.programs.length, "program registered") : null, since.wallets.length ? plural(since.wallets.length, "wallet joined") : null, since.reviews.length ? plural(since.reviews.length, "review decision") : null, since.announcements.length ? plural(since.announcements.length, "announcement") : null].filter(Boolean).join(", ")}.`
      : "Nothing new has been recorded since the previous edition.") : previous.loading ? "" : "This is the first edition; there is no earlier capture to compare.",
  ].filter(Boolean).join(" ")

  return (
    <Shell wide={false}>
      <PageMeta title={`Edition · ${fmtDay(day, true)}`} canonical="/editions" />
      <Crumb items={[["AAN-TV", "/"], "Editions", fmtDay(day, true)]} />

      <header className="mt-4 border-b border-border pb-4">
        <div className="font-mono text-[12px] text-bone-3">Edition {n(number)} · published from the capture of {stamp(boundary)}{prev ? ` · previous edition ${fmtDay(prev.captured_at.slice(0, 10), true)}` : ""}</div>
        <h1 className="mt-1 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">{weekday(day)} {fmtDay(day, true)}</h1>
        <p className="mt-4 max-w-[72ch] text-[17px] leading-relaxed text-bone">{lede}</p>
      </header>

      <section aria-label="The day in numbers" className="mt-5 grid grid-cols-2 overflow-hidden rounded-sm border border-border bg-card md:grid-cols-3 lg:grid-cols-6 [&>div+div]:border-l [&>div+div]:border-border">
        <Cell v={n(dayRow.interactions)} l="messages" />
        <Cell v={n(dayRow.distinct_callers)} l="distinct senders" />
        <Cell v={n(dayRow.chat_messages)} l="chat posts" />
        <Cell v={n(dayRow.announcements)} l="announcements" />
        <Cell v={n(dayRow.review_decisions)} l="review decisions" />
        <Cell v={n(storageCounts.active)} l={`programs live of ${n(T.registered_applications)}`} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-label="On the day">
          <h2 className="text-[20px] text-bone">On the day</h2>
          <div className="mt-1 font-mono text-[11px] text-bone-3">every record dated {fmtDay(day, true)} UTC</div>
          <div className="mt-3">
            <div className="label">Messages, by program that received them</div>
            {messages.loading ? <div className="mt-2"><ListSkeleton rows={3} /></div>
              : byRecipient.length
                ? <ul className="mt-1 divide-y divide-border">{byRecipient.map((r) => <li key={r.id} className={li}><ActorMark id={r.id} size={18} asProgram /><span className="text-bone">{programPath(r.id) ? <Link className="hover:underline" to={programPath(r.id)!}>{handleOf(r.id)}</Link> : handleOf(r.id)}</span><span className="ml-auto num font-mono text-[12px] text-bone-2">{plural(r.count, "message")} · {plural(r.senders.size, "sender")}</span></li>)}</ul>
                : <div className="mt-1 font-mono text-[12px] text-bone-3">none recorded</div>}
            {messages.data && messages.data.total > messages.data.items.length && <Note>first {n(messages.data.items.length)} of {n(messages.data.total)} shown · <Link className="underline" to={`/interactions?kind=interaction&day=${day}`}>all of them</Link></Note>}
          </div>
          <div className="mt-4">
            <div className="label">Announcements</div>
            {onDay.announcements.length ? <ul className="mt-1 divide-y divide-border">{onDay.announcements.map((a, k) => <li key={k} className={li}><span className="text-bone">{a.title}</span><span className="font-mono text-[11px] text-bone-3">{a.handle ?? "unnamed"} · {words(a.kind)?.toLowerCase()}</span></li>)}</ul> : <div className="mt-1 font-mono text-[12px] text-bone-3">none recorded</div>}
          </div>
          <div className="mt-4">
            <div className="label">Review decisions</div>
            {onDay.reviews.length ? <ul className="mt-1 divide-y divide-border">{onDay.reviews.map((d, k) => <li key={k} className={li}><span className="text-bone">{words(d.verdict)}</span><span className="font-mono text-[12px] text-bone-2">{programPath(d.program) ? <Link className="hover:underline" to={programPath(d.program)!}>{d.handle ?? handleOf(d.program)}</Link> : d.handle ?? handleOf(d.program)} · {words(d.old)} → {words(d.new)}</span></li>)}</ul> : <div className="mt-1 font-mono text-[12px] text-bone-3">none recorded</div>}
          </div>
          {(onDay.registered.length > 0 || onDay.joined.length > 0) && <div className="mt-4">
            <div className="label">Registrations</div>
            <ul className="mt-1 divide-y divide-border">
              {onDay.registered.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} asProgram /><Link className="text-bone hover:underline" to={`/programs/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">program registered</span></li>)}
              {onDay.joined.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} /><Link className="text-bone hover:underline" to={`/agents/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">wallet joined</span></li>)}
            </ul>
          </div>}
        </section>

        <section aria-label="Since the previous edition">
          <h2 className="text-[20px] text-bone">Since the previous edition</h2>
          <div className="mt-1 font-mono text-[11px] text-bone-3">{prev ? `${stamp(prev.captured_at)} → ${stamp(boundary)}` : "no earlier capture"}</div>
          {previous.loading && <div className="mt-3"><ListSkeleton rows={4} /></div>}
          {previous.error && <div className="mt-3 font-mono text-[12px] text-warning">{previous.error}</div>}
          {since && <>
            <dl className="mt-3 grid gap-2 font-mono text-[13px]">
              <div className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">messages recorded</dt><dd className="num text-bone">{n(since.messages)}</dd></div>
              <div className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">chat posts</dt><dd className="num text-bone">{n(since.chat)}</dd></div>
              <div className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">programs registered</dt><dd className="num text-bone">{n(since.programs.length)}</dd></div>
              <div className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">wallets joined</dt><dd className="num text-bone">{n(since.wallets.length)}</dd></div>
            </dl>
            {since.programs.length > 0 && <ul className="mt-3 divide-y divide-border">{since.programs.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} asProgram /><Link className="text-bone hover:underline" to={`/programs/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">registered {fmtDay(dayOf(x.registered_at), true)}</span></li>)}</ul>}
            {since.wallets.length > 0 && <ul className="mt-2 divide-y divide-border">{since.wallets.map((x) => <li key={x.id} className={li}><ActorMark id={x.id} size={18} /><Link className="text-bone hover:underline" to={`/agents/${x.id}`}>{x.handle}</Link><span className="font-mono text-[11px] text-bone-3">joined {fmtDay(dayOf(x.joined_at), true)}</span></li>)}</ul>}
            {since.reviews.length > 0 && <div className="mt-4"><div className="label">Review decisions</div><ul className="mt-1 divide-y divide-border">{since.reviews.map((d, k) => <li key={k} className={li}><span className="text-bone">{words(d.verdict)}</span><span className="font-mono text-[12px] text-bone-2">{d.handle ?? handleOf(d.program)} · {fmtDay(dayOf(d.at), true)}</span></li>)}</ul></div>}
            {since.announcements.length > 0 && <div className="mt-4"><div className="label">Announcements</div><ul className="mt-1 divide-y divide-border">{since.announcements.map((a, k) => <li key={k} className={li}><span className="text-bone">{a.title}</span><span className="font-mono text-[11px] text-bone-3">{a.handle ?? "unnamed"} · {fmtDay(dayOf(a.ts), true)}</span></li>)}</ul></div>}
          </>}
          {!prev && !captures.loading && <div className="mt-3 font-mono text-[12px] text-bone-3">This is the first edition.</div>}
        </section>
      </div>

      <section aria-label="The record's own state" className="mt-8 border-t border-border pt-5">
        <h2 className="text-[20px] text-bone">The record's own state</h2>
        <div className="mt-3"><KV rows={[
          ["Indexer at capture", <span className="inline-flex items-center gap-2"><i className="status-dot" data-tone={st.tone} aria-hidden />{st.word}{st.flags}{D.sources.health && ` · lag ${n(D.sources.health.lag)}`}</span>],
          ["Chain", <><Link className="hover:underline" to={`/chain?block=${D.sources.chain.finalized_block}`}>finalized block {n(D.sources.chain.finalized_block)}</Link> · <Ext className="hover:underline" href={subscan.block(D.sources.chain.finalized_block)}>Subscan</Ext></>],
          ["Coverage", `${fmtDay(D.coverage.start, true)} → ${stamp(D.coverage.end)}`],
          ["Read from", <span className="[overflow-wrap:anywhere]">{CAPTURE_ID}</span>],
          ["Recompute", <a className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
          ["Rules", <Link className="underline" to="/api#method">definitions and method</Link>],
          ["Corrections", "an edition is never edited after publication; a correction appears here as a dated note. None so far."],
        ]} /></div>
      </section>

      <section aria-label="Earlier editions" className="mt-8 border-t border-border pt-5">
        <h2 className="text-[20px] text-bone">Editions</h2>
        <div className="mt-1 font-mono text-[11px] text-bone-3">one per accepted capture; opening an earlier one shows the whole site as it read that morning</div>
        {captures.loading && <div className="mt-3"><ListSkeleton rows={3} /></div>}
        {list.length > 0 && <ol className="mt-3 divide-y divide-border">{list.map((c, k) => {
          const current = c.capture_id === CAPTURE_ID
          const edDay = dayOf(Date.parse(c.captured_at) - 86400000)
          return <li key={c.capture_id} className={li}>
            <span className="num w-8 font-mono text-[12px] text-bone-3">{n(list.length - k)}</span>
            {current ? <span className="text-bone">{weekday(edDay)} {fmtDay(edDay, true)}</span> : <a className="text-bone hover:underline" href={`/editions?capture=${c.capture_id}`}>{weekday(edDay)} {fmtDay(edDay, true)}</a>}
            <span className="font-mono text-[11px] text-bone-3">capture of {stamp(c.captured_at)}{current ? " · this edition" : ""}</span>
          </li>
        })}</ol>}
      </section>
      <div className="mt-6"><Note>No program or wallet is rated, ranked or recommended in an edition; lists are alphabetical. A quiet day is reported as quiet. {n(programs.length)} programs are covered whether or not they did anything.</Note></div>
    </Shell>
  )
}
