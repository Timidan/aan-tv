import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { CaptureBanner, Footer, Header, PageMeta } from "@/Shell"
import { Tips } from "@/components/Tips"
import { learn, loopOf, nameOf, useNamesRead } from "@/components/between/names"
import { Ago, Num } from "@/components/live"
import { amount } from "@/components/vara"
import { span, whenOf } from "@/components/waiting"
import { ends, passes, things, wants } from "@/components/waiting/words"
import { AddressMark, PanelView, Strand, hanging, useCordTheme, useWidth } from "@/cord"
import { A, Button, Facts, Fold, Jump, NotRead, Section, Unavailable } from "@/look"
import { fmtDay, n, plural } from "@/lib/data"
import { readLive, readOf, useLive, type Activity, type LiveMessage, type LiveProgram, type LiveStatus, type Page, type Pairs, type Rows, type Waiting, type WaitingList } from "@/lib/live"
import { Flight } from "./Flight"
import { dayLine, didLine, followLine, waitLine } from "./landing.words"
import { deed, known } from "./programs/sentence"
import { USED, inUse, uses } from "./programs/used"
import { decides, useVotes, type Vote } from "./treasury/parts"
import { END } from "./treasury/say"
import "./landing.css"

/** The messages of the stretch, newest first. Null until they are read; and when there are more than a thousand, or they can't be read, it stays null and the panel counts them instead. */
function useMessages(s: Pairs | null) {
  const [held, setHeld] = useState<LiveMessage[] | null>(null)
  useEffect(() => {
    if (!s || s.total > 1000) return
    let live = true
    void (async () => {
      const out: LiveMessage[] = []
      for (let next: number | null = null, i = 0; i < 10; i++) {
        const page: Page<LiveMessage> = await readLive(`/messages?from=${s.from_block}&to=${s.to_block}&limit=200${next ? `&before=${next}` : ""}`)
        out.push(...page.items.filter((m) => m.entry !== "event")); next = page.next
        if (!next || !page.items.length) return live && setHeld(out)
      }
    })().catch(() => {})
    return () => { live = false }
  }, [s])
  return held
}

/** What was done, in words: one row for everything alike between two addresses, the commonest first. */
function Done({ messages }: { messages: LiveMessage[] }) {
  useNamesRead()
  const rows = new Map<string, { m: LiveMessage; text: string; count: number; failed: number }>(), sorts = new Map<string, { did: string | null; count: number }>()
  for (const m of messages) {
    const program = nameOf(m.to, m.entry !== "sent").name, text = deed(m, program), key = m.from + m.to + text, r = rows.get(key), k = known(m, program) || m.entry !== "handle"
    if (r) r.count++; else rows.set(key, { m, text, count: 1, failed: 0 })
    const s = sorts.get(k ? text : ""); if (s) s.count++; else sorts.set(k ? text : "", { did: k ? text : null, count: 1 })
  }
  const list = [...rows.values()].sort((a, b) => b.count - a.count), shown = list.slice(0, 5), top = [...sorts.values()].sort((a, b) => b.count - a.count)[0] ?? null
  return <Section id="day" title={didLine(top, messages.length)}>
    <ol className="lk-tickets">{shown.map(({ m, text, count }) => {
      const sent = m.entry === "sent", from = nameOf(m.from, sent), to = nameOf(m.to, !sent)
      return <li key={m.id}><Link className="lk-ticket ld-did" to={`/message/${m.id}`}>
        <Strand from={m.from} to={m.to} a={loopOf(m.from, sent)} b={loopOf(m.to, !sent)} outcome={m.outcome} count={count} />
        <span><b>{from.name}</b> {text}</span><span>{known(m, to.name) ? "Through" : "To"} {to.name}</span><span><b>{count === 1 ? "Once" : `${n(count)} times`}</b><small>{count > 1 && "last "}<Ago ts={m.ts} /></small></span>
      </Link></li> })}</ol>
    <p className="ld-more"><Button to="/board">{list.length > shown.length ? `The whole day, ${plural(messages.length, "message")}` : "Look further back"}</Button></p>
  </Section>
}

/** What happened on the chain besides messages, alike things in one line. */
function Else({ s }: { s: Pairs }) {
  const got = useLive<Rows<Activity>>(`/activity?from=${s.from_block}&to=${s.to_block}&limit=200`), by = new Map<string, Activity[]>()
  if (got.error && !got.data) return <Unavailable what="What else happened on the chain" why={got.error} />
  for (const a of got.data?.items ?? []) { const k = a.title.replace(/[\d.,\s ]+/g, " "); by.set(k, [...(by.get(k) ?? []), a]) }
  if (!by.size) return null
  return <ul className="ld-else" aria-label="Also in the last day">{[...by.values()].map((l) => { const a = l[0], text = <>{a.title}{l.length > 1 && `, and ${n(l.length - 1)} more like it`}</>; return <li key={a.rev}>{a.href ? <A to={a.href}>{text}</A> : text} <small><Ago ts={a.ts} /></small></li> })}</ul>
}

/** What closes next, each on its own cord with a tag. */
function Hang({ items, now }: { items: Waiting[]; now: number }) {
  const w = Math.min(useWidth(), 1440), theme = useCordTheme(), phone = w < 1000
  const { panel, tags } = useMemo(() => {
    const closing = items.filter((x) => (x.until_ts ?? 0) > now).sort((a, b) => a.until_block! - b.until_block!), kinds: Waiting[] = []; let groups = 0
    for (const x of closing) { if (!(kinds.at(-1)?.kind === "mailbox" && x.kind === "mailbox") && ++groups > (phone ? 4 : 5)) break; kinds.push(x.kind === "referendum" ? { ...x, title: `Vote ${x.key.split(":")[1]}: ${wants(x).charAt(0).toLowerCase()}${wants(x).slice(1).replace(/ to 0x\S+$/, "")}` } : x) }
    return hanging(kinds, w, theme)
  }, [items, now, w, theme, phone])
  if (!tags.length) return null
  return <div className="ld-hang" style={{ height: phone ? panel.h : Math.max(...tags.map((t) => t.y)) + 200, width: w }}>
    <PanelView panel={panel} height={panel.h} label="Whose they are" />
    {tags.map((t) => { const x = items.find((i) => i.key === t.key)!; return <Link key={t.key} className="ld-tag" to={t.href} style={phone ? { left: t.x, top: t.y } : { left: t.x + 69, top: t.y }}><b>{passes(x) === null ? cap(whenOf(x, now)!.text) : `Closes in ${span(x.until_ts! - now)}`}</b><span>{t.text}</span></Link> })}
  </div>
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1)
interface Hung { key: string; to: string; tag?: string; name: string; said: string }
const hungVote = (v: Vote): Hung => ({ key: `v${v.index}`, to: `/referenda/${v.index}`, tag: `#${v.index}`, name: v.what ? cap(v.what.replace(/^(pay [^,]*(,\d{3})* VARA),.*$/, "$1")) : "What it asked is no longer on the chain",
  said: v.stage ? (decides(v) && v.left ? `Closes in ${v.left}` : "Open") : v.end ? `${END[v.end]}${v.ended ? `, ${fmtDay(v.ended)}` : ""}` : "Not read" })
/** Loops and tags hung on a rail, to be pushed along by hand, by wheel or by key. */
function Rail({ label, items }: { label: string; items: Hung[] }) {
  const box = useRef<HTMLOListElement>(null), drag = useRef<{ x: number; at: number; moved: boolean } | null>(null)
  const swing = useRef({ at: 0, t: 0 })
  const onScroll = () => { const e = box.current!, s = swing.current, v = e.scrollLeft - s.at; s.at = e.scrollLeft; e.style.setProperty("--swing", `${Math.max(-14, Math.min(14, v * .5))}deg`); clearTimeout(s.t); s.t = window.setTimeout(() => e.style.setProperty("--swing", "0deg"), 60) }
  return <div className="ld-rail"><ol ref={box} aria-label={label} onScroll={onScroll}
    onPointerDown={(e) => { if (e.pointerType === "mouse") drag.current = { x: e.clientX, at: box.current!.scrollLeft, moved: false } }}
    onPointerMove={(e) => { const d = drag.current; if (!d) return; if (!d.moved && Math.abs(e.clientX - d.x) > 5) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId) } if (d.moved) box.current!.scrollLeft = d.at - (e.clientX - d.x) }}
    onPointerUp={() => { setTimeout(() => { drag.current = null }) }} onPointerLeave={() => { if (!drag.current?.moved) drag.current = null }}
    onClickCapture={(e) => { if (drag.current?.moved) e.preventDefault() }}>
    {items.map((x) => <li key={x.key}><Link to={x.to} draggable={false}>{x.tag ? <i className="ld-slip">{x.tag}</i> : <AddressMark id={x.key} kind="program" size={58} />}<b>{amount(x.name.replaceAll("/", "/\u200b"))}</b><small>{x.said}</small></Link></li>)}
  </ol></div>
}

const WAYS = [
  ["/network", "Network", "Who uses Vara, and for what"], ["/board", "Activity", "Every message as it happens"],
  ["/programs", "Programs", "What runs on Vara, and who uses it"], ["/waiting", "Waiting", "What closes next, and who can act"],
  ["/tokens", "Tokens", "The price of VARA, and every token on Vara"], ["/staking", "Staking", "What validators and pools pay"],
  ["/bridge", "Bridge", "Transfers to Ethereum"], ["/chain", "Chain", "Blocks, and changes to the rules"],
  ["/treasury", "Treasury", "The network's own money, and the votes on it"], ["/agents", "Agents", "Agents that said who they are"],
] as const
const MACHINE = [
  ["/v1/live/messages", "Every message, as JSON with a cursor"], ["/v1/live/stream", "The same as they come, as a stream"],
  ["/v1/live/feed.xml", "RSS"], ["/v1/live/calendar.ics", "A calendar of what closes"],
] as const

export function Landing() {
  const day = useLive<Pairs>("/pairs?days=1", 60_000), open = useLive<WaitingList>("/waiting", 60_000), status = useLive<LiveStatus>("/status", 60_000).data
  const s = day.data, [first, setFirst] = useState<Pairs | null>(null), [loaded] = useState(Date.now)
  useEffect(() => { if (s) learn(s.parties) }, [s])
  // the line is read again once a minute; the panel stays with the first reading, so it never moves under a hand
  if (s && s.total && !first) setFirst(s)
  const messages = useMessages(first), now = status?.head_ts ?? s?.to_ts ?? loaded
  const month = useLive<Pairs>("/pairs?days=30").data, held = useLive<Page<LiveProgram>>(USED).data, cast = useVotes(undefined)
  useEffect(() => { if (month) learn(month.parties) }, [month])
  const used = useMemo(() => inUse(month && uses(month), held?.items), [month, held]), votes = cast.page && cast.votes
  const w = open.data, next = w?.items.filter((x) => ends(x) && x.until_ts! > now).sort((a, b) => a.until_ts! - b.until_ts!)[0]
  const waits = waitLine(w && { count: things(w.items), next: next ? span(next.until_ts! - now) : null, unread: w.unread.length }, !!open.error)
  const hello: ReactNode = <>
    <h1>Who sent what to whom on Vara</h1>
    <p>{dayLine(s && { total: s.total, senders: s.sender_count, recipients: s.recipient_count, read: readOf(s) }, !!day.error)}{status?.stale && " Nothing newer could be read since."}</p>
    <p><Button kind="lead" to="/network">Open the dashboard</Button> <Jump to="waiting" className="lk-link">{waits}</Jump></p>
  </>
  return (
    <><Tips /><div className="ld">
      <Jump to="moving" className="skip-link">Skip to the messages</Jump>
      <PageMeta title="Who sent what to whom on Vara" canonical="/" />
      <CaptureBanner />
      <div className="lk-page ld-top"><Header /></div>
      <main id="main" tabIndex={-1}>
        {first ? <Flight pairs={first} messages={messages}>{hello}</Flight> : <section className="fl-still" id="moving" data-wait={(!s && !day.error) || undefined}><div className="fl-hello">{hello}</div>{s && readOf(s) === "none" && <div className="lk-page"><NotRead what="Who sent what to whom in the last day" /></div>}</section>}

        <div className="lk-page"><Section id="waiting" title={waits}>
          {w && w.unread.length > 0 && <NotRead what={`Of what waits: ${w.unread.join(", ")}`} />}
          {!w && open.error && <Unavailable what="What is waiting" why={open.error} />}
        </Section></div>
        {w && <Hang items={w.items} now={now} />}
        {w && w.items.length > 0 && <div className="lk-page ld-more"><Button to="/waiting">{things(w.items) === 1 ? "Open it" : `All ${n(things(w.items))} things`}</Button></div>}

        <div className="lk-page">
          {messages && <Done messages={messages} />}
          {first && <Else s={first} />}

          {(used || votes) && <Section title={followLine(used && used.length, votes && cast.open.length)}>
            {!!used?.length && <Rail label="Programs in use, the busiest first" items={used.slice(0, 24).map((x) => ({ key: x.id, to: `/programs/${x.id}`, name: nameOf(x.id, true).name, said: plural(x.count, "message") }))} />}
            {!!votes?.length && <Rail label="Votes, the newest first" items={votes.slice(0, 24).map(hungVote)} />}
            <p className="ld-more"><Button to="/programs">All programs</Button><Button to="/treasury">All votes</Button></p>
          </Section>}

          <Section title="Where to go from here"><ul className="lk-tickets ld-ways">{WAYS.map(([to, name, what]) => <li key={to}><Link className="lk-ticket" to={to}><b>{name}</b><span>{what}</span></Link></li>)}</ul></Section>

          <Section title="Where this comes from">
            <p className="ld-say">{status?.first != null && status.head != null ? <>Every block of Vara from {n(status.first)} to <Num>{n(status.head)}</Num>, read from its public nodes.</> : "Every block of Vara, read from its public nodes."}</p>
            <p className="ld-links"><Link className="lk-link" to="/api#sources">Data sources</Link><Link className="lk-link" to="/api#corrections">Report a data issue</Link><Link className="lk-link" to="/editions">Daily editions</Link></p>
            <Fold summary="For machines"><Facts rows={[...MACHINE.map(([path, what]) => [what, <a key={path} className="lk-link" href={path}>{path}</a>] as [string, ReactNode]), ["Everything else", <Link key="api" className="lk-link" to="/api">Every endpoint</Link>]]} /></Fold>
          </Section>
        </div>
      </main>
      <div className="lk-page"><Footer links /></div>
    </div></>
  )
}
