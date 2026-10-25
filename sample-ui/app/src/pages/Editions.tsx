import type { ReactNode } from "react"
import { Link } from "react-router"
import { Crumb, Ext, KV, Note, PageMeta, Shell, Unavailable } from "@/Shell"
import { ActorMark } from "@/components/marks/ActorMark"
import { ListSkeleton, Skel } from "@/components/skeleton"
import { QuietState } from "@/components/quiet"
import { CAPTURE_ID, explorerUrl, useExplorer, useJson } from "@/lib/api"
import { HourBars } from "@/components/hourbars"
import { Letters, Reveal } from "@/components/motion"
import { Bars } from "@/pages/detail"
import { fmtDay, kindOf, n, programPath } from "@/lib/data"
import { subscan } from "@/lib/vara"

/* The daily edition. One per accepted capture, published the morning after the day it reports: what the record holds
   for that day, what changed since the previous edition, and where every figure came from. Core writes each edition
   once, when its capture is accepted, and stores it with the capture; this page only shows what was stored, so an
   edition is never edited after it is published. A read that failed is shown as unavailable, never as a quiet zero. */

export type DaySummary = { day: string; messages: number; by_hour: number[]; distinct_senders: number; distinct_recipients: number; by_kind: Record<string, number>; recipients: { id: string; messages: number; senders: number }[]; senders: { id: string; messages: number; recipients: number }[] }
type Line = { title: string; detail: string; id?: string; program?: boolean; href?: string }
type Gap = { from: string; to: string; days: number }
export type Reading = { label: string; value: string; change: string | null; deadline: string | null; href: string | null }
export type Edition = {
  method: string; number: number; captured_at: string; day: string; title: string; lede: string
  predecessor: { capture_id: string; captured_at: string } | null
  hours: number[] | null
  on_day: { quiet: boolean; recipients: { id: string; handle: string; messages: number }[]; announcements: Line[]; reviews: Line[]; registrations: Line[] }
  since: null | { quiet: boolean; range: string; stats: { label: string; value: number; href: string }[]; programs: Line[]; wallets: Line[]; reviews: Line[]; announcements: Line[]; accounts: Line[]; counts: Line[]; footer: string }
  state: { coverage_start: string; coverage_end: string; finalized_block: number }
  // method edition-2 onwards; earlier editions were stored without these
  check?: { checked_at: string; next_check_at: string }
  silence?: null | { days: number; since: string; rank: number; of: number; earlier: Gap[] }
  wake?: null | { days: number; ts: string; sender: { id: string; handle: string }; program: { id: string; handle: string } | null; href: string }
  readings?: Reading[]
  archive?: null | { date: string; rule: "same-date" | "busiest"; title: string; detail: string; href: string }
}

const span = (g: Gap) => `${fmtDay(g.from)} to ${fmtDay(g.to)}`
/** The current gap against the season's earlier ones, by their dates: the day counts stay in the lede, measured one way. */
export function silenceContext(s: NonNullable<Edition["silence"]>) {
  const longer = s.earlier.slice(0, s.rank - 1)
  if (!longer.length) return "No gap this season has run longer."
  if (longer.length === 1) return `Only one gap this season ran longer, ${span(longer[0]!)}, and it ended with new messages.`
  return `${n(longer.length)} gaps this season ran longer, the longest ${span(longer[0]!)}; each ended with new messages.`
}
/** The edition's readings, decided and dated ones first, at most `max`. */
export function topReadings(rows: Reading[] | undefined, max: number) {
  const rank = (r: Reading) => (r.deadline ? 0 : r.label.startsWith("Referendum") ? 1 : r.label.startsWith("Treasury") ? 2 : 3)
  return [...(rows ?? [])].sort((a, b) => rank(a) - rank(b)).slice(0, max)
}
export const readingDetail = (r: Reading) => [r.value, r.change, r.deadline && `decision closes about ${fmtDay(r.deadline.slice(0, 10))}`].filter(Boolean).join(" · ")
/** "26 Oct around 02:15 UTC": the capture runs once a day, so the next check is a time of day, not a promise. */
export const nextCheck = (iso: string) => `${fmtDay(iso.slice(0, 10))} around ${iso.slice(11, 16)} UTC`
type Editions = { items: { capture_id: string; number: number; day: string; title: string; captured_at: string }[] }
const stamp = (iso: string) => `${fmtDay(iso.slice(0, 10), true)} ${iso.slice(11, 16)} UTC`
const li = "flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[14px]"
const link = "hover:text-bone hover:underline"

/** Stored lines as written at generation: an actor mark when the line names one, a link when it had one. */
function Lines({ rows, label, empty, className = "mt-1" }: { rows: Line[]; label?: string; empty?: ReactNode; className?: string }) {
  if (!rows.length && !empty) return null
  return <div className={label ? "mt-4" : "mt-3"}>
    {label && <div className="label">{label}</div>}
    {rows.length ? <ul className={`${className} divide-y divide-border`}>{rows.map((x, k) => <li key={`${x.id ?? ""}-${k}`} className={li}>
      {x.id && <ActorMark id={x.id} size={18} asProgram={x.program} />}
      {x.href ? <Link className="text-bone hover:underline" to={x.href}>{x.title}</Link> : <span className="text-bone">{x.title}</span>}
      <span className="font-mono text-[12px] text-bone-2">{x.detail}</span>
    </li>)}</ul> : empty}
  </div>
}

export function EditionsPage() {
  const edition = useExplorer<Edition>("/edition")
  const editions = useJson<Editions>("/v1/explorer/editions")
  const e = edition.data
  const list = editions.data?.items ?? []
  const records = (kind: string) => `/interactions?kind=${kind}&day=${e?.day}#search`
  const since = e?.since ?? null

  return (
    <Shell wide={false}>
      <PageMeta title={e ? `Edition · ${fmtDay(e.day, true)}` : "Edition"} canonical="/editions" image={`${location.origin}/v1/explorer/cards/edition.png?capture=${CAPTURE_ID}`} />
      <Crumb items={[["AAN-TV", "/"], "Editions", e ? fmtDay(e.day, true) : "this edition"]} />

      {edition.loading ? <div className="mt-4 grid gap-3 border-b border-border pb-4"><Skel className="h-3 w-56" /><Skel className="h-14 w-3/4" /><Skel className="h-20 w-full" /></div>
        : !e ? <div className="mt-6"><Unavailable what="This edition" why={edition.error ?? "it was not returned"} /></div>
        : <>
          <header className="mt-4 border-b border-border pb-4">
            <div className="font-mono text-[12px] text-bone-3">Edition {n(e.number)} · from the capture of {stamp(e.captured_at)}</div>
            <h1 className="mt-1 font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone"><Letters text={e.title} /></h1>
            <p className="mt-4 max-w-[72ch] text-[17px] leading-relaxed text-bone">{e.lede}</p>
            {e.silence && <p className="mt-2 max-w-[72ch] text-[15px] leading-relaxed text-bone-2">{silenceContext(e.silence)}</p>}
            {e.check && <p className="mt-2 font-mono text-[12px] text-bone-3">Checked {stamp(e.check.checked_at)} · next check {nextCheck(e.check.next_check_at)}</p>}
            <p className="mt-2 font-mono text-[12px] text-bone-3">The day's records: <Link className={link} to={records("interaction")}>messages</Link> · <Link className={link} to={records("chat")}>chat posts</Link> · <Link className={link} to={records("announcement")}>announcements</Link> · <Link className={link} to={records("review")}>review decisions</Link></p>
            <div className="mt-5 max-w-[72ch]">
              <div className="label">Messages through the day, UTC</div>
              {!e.hours ? <div className="mt-2"><Unavailable what="Messages through the day" why="the day's summary was not stored with this edition" /></div>
                : e.hours.some(Boolean) ? <div className="mt-1"><HourBars hours={e.hours} height={56} /></div>
                : <QuietState glyph="tape">no messages that day</QuietState>}
            </div>
          </header>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section aria-label="On the day">
              <h2 className="text-[20px] text-bone">On the day</h2>
              {e.on_day.quiet
                ? <div className="mt-3"><QuietState glyph="tape">nothing recorded on the day: no messages, announcements, review decisions or registrations</QuietState></div>
                : <>
                  {e.on_day.recipients.length > 0
                    ? <div className="mt-3">
                      <div className="label">Messages, by program that received them</div>
                      <div className="mt-2"><Bars rows={e.on_day.recipients.map((r) => ({ id: r.id, label: r.handle, value: r.messages, to: programPath(r.id), kind: kindOf(r.id, true) }))} /><Note><Link className="underline" to={records("interaction")}>every message of the day</Link></Note></div>
                    </div>
                    : <div className="mt-3"><div className="label">Messages</div><QuietState glyph="tape">none recorded</QuietState></div>}
                  <Lines label="Announcements" rows={e.on_day.announcements} empty={<QuietState glyph="filament">none recorded</QuietState>} />
                  <Lines label="Review decisions" rows={e.on_day.reviews} empty={<QuietState glyph="rosette">none recorded</QuietState>} />
                  <Lines label="Registrations" rows={e.on_day.registrations} />
                </>}
            </section>

            <section aria-label="Since the previous edition">
              <h2 className="text-[20px] text-bone">Since the previous edition</h2>
              <div className="mt-1 font-mono text-[11px] text-bone-3">{since ? since.range : "no earlier capture"}</div>
              {!since || !e.predecessor ? <div className="mt-3"><QuietState glyph="rosette">This is the first edition.</QuietState></div>
                : since.quiet ? <div className="mt-3"><QuietState glyph="rosette">nothing new since {stamp(e.predecessor.captured_at)}</QuietState></div>
                : <>
                  {since.stats.length > 0 && <dl className="mt-3 grid gap-2 font-mono text-[13px]">
                    {since.stats.map((s) => <div key={s.label} className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-bone-2">{s.label}</dt><dd className="num text-bone"><Link className="hover:underline" to={s.href}>{n(s.value)}</Link></dd></div>)}
                  </dl>}
                  <Lines rows={since.programs} />
                  <Lines rows={since.wallets} />
                  <Lines label="Review decisions" rows={since.reviews} />
                  <Lines label="Announcements" rows={since.announcements} />
                  {since.accounts.length > 0 && <>
                    <Lines label="Accounts whose balance or nonce changed" rows={since.accounts} />
                    <Note>A chain reading at two finalized blocks. It shows that the account changed, not why, and not where any VARA went; a nonce counts transactions the account signed, whatever they were.</Note>
                  </>}
                  <Lines label="Our counts against the indexer's, messages received" rows={since.counts} />
                </>}
              {since && <p className="mt-3 font-mono text-[12px] leading-relaxed text-bone-3">{since.footer}</p>}
              {e.readings && e.readings.length > 0 && <Lines label="Vara readings that moved or carry a deadline" rows={e.readings.map((r) => ({ title: r.label, detail: readingDetail(r), href: r.href ?? undefined }))} />}
              {e.archive && <Lines label="From the archive" rows={[{ title: e.archive.title, detail: e.archive.detail, href: e.archive.href }]} />}
            </section>
          </div>

          <Reveal><section aria-label="The record's own state" className="mt-8 border-t border-border pt-5">
            <h2 className="text-[20px] text-bone">The record's own state</h2>
            <div className="mt-3"><KV rows={[
              ["Coverage", <>{fmtDay(e.state.coverage_start, true)} → {stamp(e.state.coverage_end)} · <Link className="hover:underline" to={`/chain?block=${e.state.finalized_block}`}>finalized block {n(e.state.finalized_block)}</Link> · <Ext className="hover:underline" href={subscan.block(e.state.finalized_block)}>Subscan</Ext></>],
              ["Read from", <span className="[overflow-wrap:anywhere]">{CAPTURE_ID}</span>],
              ["Recompute", <a className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
              ["Rules", <Link className="underline" to="/api#method">definitions and method</Link>],
              ["Corrections", <>an edition is written once and never edited; corrections are published as dated notes on the <Link className="underline" to="/api#corrections">corrections page</Link></>],
            ]} /></div>
          </section></Reveal>
        </>}

      <Reveal><section aria-label="Earlier editions" className="mt-8 border-t border-border pt-5">
        <h2 className="text-[20px] text-bone">Earlier editions</h2>
        {editions.loading && <div className="mt-3"><ListSkeleton rows={3} /></div>}
        {editions.error && <div className="mt-3"><Unavailable what="Earlier editions" why={editions.error} /></div>}
        {list.length > 0 && <ol className="mt-3 divide-y divide-border">{list.map((c) => {
          const current = c.capture_id === CAPTURE_ID
          return <li key={c.capture_id} className={li}>
            <span className="num w-8 font-mono text-[12px] text-bone-3">{n(c.number)}</span>
            {current ? <span className="text-bone">{c.title}</span> : <a className="text-bone hover:underline" href={`/editions?capture=${c.capture_id}`}>{c.title}</a>}
            <span className="font-mono text-[11px] text-bone-3">capture of {stamp(c.captured_at)}{current ? " · this edition" : ""}</span>
          </li>
        })}</ol>}
      </section></Reveal>
    </Shell>
  )
}
