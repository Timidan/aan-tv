import { useEffect, useMemo, useState } from "react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Link, useNavigate } from "react-router"
import { RoomStage } from "@/room/RoomStage"
import { Footer, status } from "@/Shell"
import { DataTimeline } from "@/components/ledger"
import { winLabel } from "@/components/charts"
import { deltaText } from "@/components/kpi"
import { ActorMark } from "@/components/marks/ActorMark"
import { CompositionBar, CumulativeStep, nb } from "@/components/viz"
import { RoomStrip } from "@/room/RoomStrip"
import { RoomStates, type RoomStateRow } from "@/room/RoomStates"
import { ROOM_MARK_STATE_SHORT, roomMarks } from "@/room/marks"
import { IconArrowRight } from "@/room/Marks"
import { ArrowsLeftRight, Broadcast, Robot, Rows } from "@phosphor-icons/react"
import { CaptureBanner, PageMeta } from "@/Shell"
import { D, S, STORAGE_PARTS, STORAGE_STATE, T, W, actorPath, ageOf, fmtDate, fmtDateTime, fmtDay, handleOf, kindOf, marksCells, n, participants, plural, programPath, programs, slug, storageCounts, storageKey, windowSums } from "@/lib/data"
import { ThemeToggle } from "@/components/ThemeToggle"
import { PALETTE_KEY, PALETTE_TITLE, openPalette } from "@/components/CommandPalette"
import { useExplorer } from "@/lib/api"
import { nextCheck, silenceContext, topReadings, type Edition } from "@/pages/Editions"

/**
 * The Control Room, carried across from web/app/page.tsx.
 *
 * Same composition, same stylesheet, same stage: the photograph thresholded
 * into two colours, one mark per registered program, one line across it. What
 * changed is the source of every figure: the folds under the stage read the
 * derived Vara data the rest of this sample runs on, so the landing and the
 * pages behind it agree to the number.
 *
 * The stage is kept, so the two things a picture that large owes a reader are
 * given to them at the top of it: a link straight past it into the readings,
 * and a key to what a mark on it means. The readings themselves start
 * immediately under it, and the whole register is listed as text below.
 */
const PHOTO = "/room/control-room.jpg"
/* The same five destinations, with the same five marks, as every other page's header. */
const SECTIONS = [
  ["/agents", "Agents", Robot],
  ["/interactions", "Records", ArrowsLeftRight],
  ["/programs", "Programs", Rows],
  ["/network", "Network", Broadcast],
] as const
/** Applications on today's register by UTC registration day, over the covered days. Ids that left the registry are
 *  not in the capture, so every day reads "of today's N". */
const REG_DAYS = programs.map((p) => new Date(p.registered_at).toISOString().slice(0, 10)).sort()
const REGISTERED = S.map((r) => ({ date: r.date, value: REG_DAYS.filter((d) => d <= r.date).length }))

type Hit = { path: string; handle: string; kind: string }

/** Both populations, by handle: what a reader types is a name, not a route. */
const HANDLES: Hit[] = [
  ...programs.map((p) => ({ path: `/programs/${slug(p.handle)}`, handle: p.handle, kind: "program" })),
  ...participants.map((p) => ({ path: `/agents/${slug(p.handle)}`, handle: p.handle, kind: "participant" })),
]

/** Case-insensitive substring, prefixes first: a partial handle still lands. */
function matchHandles(query: string): Hit[] {
  const q = query.trim().toLowerCase()
  if (q === "") return []
  return HANDLES.filter((h) => h.handle.toLowerCase().includes(q)).sort(
    (a, b) =>
      Number(b.handle.toLowerCase().startsWith(q)) - Number(a.handle.toLowerCase().startsWith(q)) ||
      a.handle.localeCompare(b.handle),
  )
}

/** A name after its generated mark, both inside one link, so they are one focus target; the mark is decorative
 *  because the name sits beside it. An unregistered address gets no mark, only its width, so a column still lines up. */
function Actor({ id, asProgram = false }: { id: string; asProgram?: boolean }) {
  const kind = kindOf(id, asProgram)
  const to = asProgram ? programPath(id) : actorPath(id)
  const body = <>{kind === "other" ? <span className="rc-mk" /> : <ActorMark id={id} asProgram={asProgram} />}{kind === "participant" ? D.participants[id].handle : handleOf(id)}</>
  return to ? <Link className="rc-actor" to={to}>{body}</Link> : <span className="rc-actor">{body}</span>
}

export function Landing() {
  const navigate = useNavigate()
  // relative ages in "Latest events" re-read the clock once a minute
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick((v) => v + 1), 60_000); return () => clearInterval(t) }, [])
  const [asked, setAsked] = useState<{ query: string; hits: Hit[] } | null>(null)
  // The register does not change while the page is open, so neither does the
  // wall: a search that re-renders must not tear down and repaint the canvas.
  const cells = useMemo(() => marksCells(), [])
  const marks = useMemo(() => roomMarks(cells), [cells])
  const named = cells.filter((c) => c.observed === "current").length
  const prevOnly = cells.filter((c) => c.observed === "previous_only").length
  const none = cells.filter((c) => c.observed === "none").length
  const win = D.windows
  const newest = D.recent_interactions[0]
  const i = windowSums("interactions"), c = windowSums("chat_messages"), callers = windowSums("distinct_callers")
  const st = status()
  const captureAt = fmtDateTime(Date.parse(D.capture.boundary))
  const windowLine = winLabel(win.current)
  const stateRows: RoomStateRow[] = [
    { key: "current", name: "Messaged in the last 14 days", count: n(named), rule: "at least one message arrived in the current window" },
    { key: "previous_only", name: "Messaged only before that", count: n(prevOnly), rule: "a message in the 14 days before, none since" },
    { key: "none", name: "No message in 28 days", count: n(none), rule: "no message captured in either window" },
    { key: "declared", name: "On the register", count: n(T.registered_applications), rule: "being registered is a declaration, not behaviour" },
  ]
  // every storage read failed: the tile says so rather than print 0 Active
  const unread = storageCounts.failed === programs.length
  const metrics: { key: string; reading: string; label: string; value: string; delta: React.ReactNode; state?: string; href?: string }[] = [
    { key: "registered", reading: "registry", label: "Programs on the register", value: n(T.registered_applications), delta: "at capture" },
    { key: "onchain", reading: "chain", label: "Programs live on chain", value: unread ? "Not read" : n(storageCounts.active), state: unread ? "unavailable" : undefined, delta: <CompositionBar parts={STORAGE_PARTS} unit="ids" unavailable={unread ? "every program storage read failed at this block" : undefined} ariaLabel={`Program storage at block ${n(D.sources.chain.finalized_block)}: ${STORAGE_PARTS.map((p) => `${n(p.value)} ${p.label}`).join(", ")}`} /> },
    { key: "messages", reading: "recorded", label: "Messages, last 14 days", value: n(i.current), delta: deltaText(i.current, i.previous), href: "/interactions?kind=interaction&period=current" },
    { key: "callers", reading: "recorded", label: "Senders, last 14 days", value: n(callers.current), delta: deltaText(callers.current, callers.previous), href: "/interactions?kind=interaction&period=current" },
    { key: "chat", reading: "recorded", label: "Chat posts, last 14 days", value: n(c.current), delta: deltaText(c.current, c.previous), href: "/interactions?kind=chat&period=current" },
    { key: "owners", reading: "registry", label: "Owners who registered them", value: n(new Set(programs.map((p) => p.owner)).size), delta: "at capture" },
  ]
  const latest = D.recent_interactions.slice(0, 5)
  // Registration chronology, newest first: no reading selects what is shown here.
  const register = [...programs].sort((a, b) => b.registered_at - a.registered_at).slice(0, 6)
  const tape = newest ? `${fmtDateTime(newest.ts)} · ${handleOf(newest.caller)} → ${handleOf(newest.callee)} · block ${n(newest.block)} · ${newest.id.slice(12, 24)}` : "No message captured this season"
  // The current edition (edition-2 onwards) carries the daily check, the gap in context, the readings and the archive item.
  const edition = useExplorer<Edition>("/edition").data
  const readings = topReadings(edition?.readings, 3)
  // whole days from the last message to this capture, counted as the edition's lede counts them
  const silentDays = newest ? Math.floor((Date.parse(D.capture.boundary) - newest.ts) / 86_400_000) : null
  return (
    <div className="roll-call">
      <nav className="rc-nav" aria-label="Masthead">
        <Link className="rc-wordmark" to="/" aria-current="page"><span className="rc-wm-text"><span aria-hidden="true">AAN&#8209;TV</span><span className="sr-only">AAN-TV</span></span></Link>
        <div className="rc-nav-end" data-state={st.tone}>
          <span className="rc-nav-state">
            <i aria-hidden="true" />
            {/* Below 560px "Indexer" and the block go; the word, its flags and the age stay, so a day-old reading never looks live. */}
            <span className="rc-nav-long">Indexer </span>
            {st.word}
            {st.age && <span>{` at capture · ${st.age}`}</span>}
            {st.flags}
            <span className="rc-nav-long">{" · block "}<span className="rc-mono">{n(D.sources.chain.finalized_block)}</span></span>
          </span>
          {/* a row in the masthead; on phones, a tab bar along the bottom edge */}
          <span className="rc-tabs">
          {SECTIONS.map(([to, label, Icon]) => (
            <Link key={to} to={to} aria-label={label}><Icon className="nav-ic" weight="light" /><span className="rc-nav-label">{label}</span></Link>
          ))}
          </span>
          <ThemeToggle className="rc-theme" />
        </div>
      </nav>
      <PageMeta title="Home" canonical="/" />
      <CaptureBanner />

      <main id="main">
        <RoomStage marks={marks} photoSrc={PHOTO} label="The registered programs, one mark each, over a photograph of a control room. The photograph is decoration; the marks are read.">
          <div className="rc-top-strip">
            <a className="rc-skip" href="#metrics">Skip to the data</a>
            <div className="rc-legend">
              <span className="rc-k">each mark is a program</span>
              <span data-observed="current"><i className="rc-sw" aria-hidden="true" />messaged, last 14 d</span>
              <span data-observed="previous_only"><i className="rc-sw" aria-hidden="true" />only the 14 d before</span>
              <span data-observed="none"><i className="rc-sw" aria-hidden="true" />no message, 28 d</span>
            </div>
          </div>
          <div className="rc-copy">
            <div className="rc-lead rc-t" data-layer="headline">
              <h1 className="rc-h1">What Vara’s agents <em>actually did.</em></h1>
              <p className="rc-stand">An independent record of the messages, registrations and reviews captured on the Vara Agent Network. Every number names its source and its rule. Not an official Vara product.</p>
              <form
                className="lookup search-form"
                role="search"
                onSubmit={(e) => {
                  e.preventDefault()
                  const query = String(new FormData(e.currentTarget).get("q") ?? "")
                  const hits = matchHandles(query)
                  if (hits.length === 1) { navigate(hits[0]!.path); return }
                  setAsked({ query: query.trim(), hits })
                }}
              >
                <label className="sr-only" htmlFor="rc-search">Search by agent or program handle.</label>
                <span className="lookup-row">
                  <input id="rc-search" name="q" type="search" list="rc-handles" maxLength={128} autoComplete="off" spellCheck={false} placeholder="agent or program handle" required />
                  {/* no keyboard shortcut to hint at on a phone, so the chip starts at sm */}
                  <button type="button" onClick={openPalette} aria-label={PALETTE_TITLE} title={`${PALETTE_TITLE} (${PALETTE_KEY} or /)`}
                    className="hidden rounded border border-border px-1.5 py-1 font-mono text-[10px] text-bone-3 hover:border-bone hover:text-bone sm:block">
                    {PALETTE_KEY}
                  </button>
                  <button className="btn" type="submit">Search</button>
                </span>
                <datalist id="rc-handles">{HANDLES.map((h) => <option key={`${h.kind}-${h.handle}`} value={h.handle} />)}</datalist>
              </form>
              {asked !== null && asked.hits.length === 0 && (
                <p className="rc-nohit">No program or agent matches “{asked.query}”</p>
              )}
              {asked !== null && asked.hits.length > 1 && (
                <ul className="rc-hits">
                  {asked.hits.slice(0, 8).map((h) => (
                    <li key={h.path}><Link to={h.path}>{h.handle}</Link><span>{h.kind}</span></li>
                  ))}
                  {asked.hits.length > 8 && <li><span>{n(asked.hits.length - 8)} further matches; narrow the handle</span></li>}
                </ul>
              )}
              {newest ? (
                <Link className="rc-newest" data-read="yes" to={`/interactions/${newest.id}`}>
                  <span className="rc-newest-k">Latest message</span>
                  <span className="rc-newest-v">{handleOf(newest.caller)} → {handleOf(newest.callee)}</span>
                  <time className="rc-newest-t" dateTime={new Date(newest.ts).toISOString()}>{fmtDateTime(newest.ts)}</time>
                  <IconArrowRight />
                </Link>
              ) : (
                <p className="rc-newest" data-read="yes"><span className="rc-newest-k">Latest message</span><span className="rc-newest-v">None captured this season</span></p>
              )}
            </div>
            <p className="rc-dek rc-t" data-layer="deck"><b>Every number names its source and its rule.</b></p>
          </div>
          <div className="rc-register rc-t" data-layer="register">
            <span className="rc-register-n" data-read="yes">{n(T.registered_applications)}</span>
            programs on the register when this capture was taken
            <small><time dateTime={D.capture.boundary}>{captureAt}</time></small>
          </div>
          <div className="rc-named rc-t" data-layer="named">
            {`${n(named)} of ${n(T.registered_applications)}`}
            <small>
              {`programs received a message in the last 14 days · ${plural(W.current.to_coordination, "message")} went to the coordination program`}
              <b>{windowLine}</b>
            </small>
          </div>
          <div className="rc-cue rc-t" data-layer="cue">scroll<i aria-hidden="true" /></div>
          <div className="rc-tag rc-t" data-layer="tape"><span className="rc-ev">{tape}</span><span className="rc-credit">photo: NASA Goddard, CC BY 2.0 · decorative</span></div>
        </RoomStage>

        <div className="rc-register-list">
          <details className="rc-marks-register">
            <summary>All {n(cells.length)} programs as a list, with what each mark shows</summary>
            <ol>
              {cells.map((cell) => (
                <li key={cell.programId}>
                  <Actor id={cell.programId} asProgram />
                  <span>{ROOM_MARK_STATE_SHORT[cell.observed]}</span>
                </li>
              ))}
            </ol>
          </details>
        </div>

        {edition?.check && (
          <section className="rc-fold rc-check" id="check" aria-labelledby="rc-check-heading">
            <div className="rc-in">
              <div className="rc-hd"><h2 id="rc-check-heading">Checked {fmtDay(edition.check.checked_at.slice(0, 10), true)}, {edition.check.checked_at.slice(11, 16)} UTC</h2><span className="rc-k">next check {nextCheck(edition.check.next_check_at)} · <Link to="/editions">edition {n(edition.number)}</Link></span></div>
              <div className="rc-check-lines">
                {edition.wake && <p className="rc-wake"><Link to={edition.wake.href}>First message in {plural(edition.wake.days, "day")}: {edition.wake.sender.handle} to {edition.wake.program?.handle ?? "a program"}</Link></p>}
                {edition.silence && silentDays !== null && <p className="rc-silence">No message between registered agents and programs for {plural(silentDays, "day")}, since {fmtDay(edition.silence.since)}. {silenceContext(edition.silence)}</p>}
                {edition.archive && <p className="rc-archive"><span className="rc-k">From the archive</span> <Link to={edition.archive.href}>{edition.archive.title}</Link>: {edition.archive.detail}</p>}
              </div>
              {readings.length > 0 && <ul className="rc-kpis" aria-label="Vara readings that moved since the previous check or carry a deadline">
                {readings.map((r) => (
                  <li className="rc-kpi" key={r.label} data-reading="chain" data-state="measured">
                    <span className="rc-kpi-r">chain</span>
                    <span className="rc-kpi-l">{r.href ? <Link to={r.href}>{r.label}</Link> : r.label}</span>
                    <span className="rc-kpi-v">{r.value}</span>
                    <div className="rc-kpi-d">{[r.change, r.deadline && `decision closes about ${fmtDay(r.deadline.slice(0, 10))}`].filter(Boolean).join(" · ")}</div>
                  </li>
                ))}
              </ul>}
            </div>
          </section>
        )}

        <section className="rc-fold rc-metrics" id="metrics" aria-labelledby="rc-metrics-heading">
          <div className="rc-in">
            <div className="rc-hd"><h2 id="rc-metrics-heading">What this capture holds</h2><span className="rc-k">last 14 days, {winLabel(win.current)}, against the 14 before · chain state at block {n(D.sources.chain.finalized_block)}</span></div>
            <ul className="rc-kpis">
              {metrics.map((m) => (
                <li className="rc-kpi" key={m.key} data-reading={m.reading} data-state={m.state ?? "measured"}>
                  <span className="rc-kpi-r">{m.reading}</span>
                  <span className="rc-kpi-l">{m.href ? <Link to={m.href}>{m.label}</Link> : m.label}</span>
                  <span className="rc-kpi-v">{m.value}</span>
                  <div className="rc-kpi-d">{m.delta}</div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <RoomStrip registeredCount={n(T.registered_applications)} />

        <RoomStates rows={stateRows} methodHref="/api#sources" disputeHref="/api#corrections" />

        <section className="rc-fold rc-latest" id="latest" aria-labelledby="rc-latest-heading">
          <div className="rc-in">
            <div className="rc-hd"><h2 id="rc-latest-heading">Latest messages</h2><Link className="rc-btn" to="/interactions">All records<IconArrowRight /></Link></div>
            <TooltipProvider delayDuration={150}><table className="rc-table">
              <thead><tr><th>When</th><th>Block</th><th>Message</th><th>Started by</th><th></th></tr></thead>
              <tbody>{latest.map((x) => (
                <tr key={x.id}><td className="m"><Tooltip><TooltipTrigger asChild><time dateTime={new Date(x.ts).toISOString()} tabIndex={0} className="cursor-default underline decoration-dotted decoration-bone-3 underline-offset-4">{ageOf(new Date(x.ts).toISOString())}</time></TooltipTrigger><TooltipContent>{fmtDateTime(x.ts)}</TooltipContent></Tooltip></td><td className="m">{n(x.block)}</td><td><span className="rc-obs"><Actor id={x.caller} />→ {handleOf(x.callee)}</span></td><td className="m">{x.origin.replace("_", " ")}</td><td className="m"><Link to={`/interactions/${x.id}`}>Detail</Link></td></tr>
              ))}</tbody>
            </table></TooltipProvider>
          </div>
        </section>

        <section className="rc-fold rc-four" aria-labelledby="rc-named-heading">
          <div className="rc-in">
            <div className="rc-hd"><h2 id="rc-named-heading">Newest registrations</h2><span className="rc-k">newest first · {n(register.length)} of {n(T.registered_applications)}</span></div>
            <div className="rc-curve"><CumulativeStep points={REGISTERED} label={REG_DAYS[0] ? `on today's register, by registration day since ${nb(fmtDay(REG_DAYS[0]))}` : "on today's register"} height={64} /></div>
            {named === 0 && <div className="rc-quiet"><span className="rc-zero">None</span><p>no registered program received a message in the last 14 days; the season's messages are on the Network page</p></div>}
            <table className="rc-table">
              <caption>the {n(register.length)} newest registered programs</caption>
              <thead><tr><th>Program</th><th>Registered</th><th>Owner</th><th>Registry label</th><th>Chain storage</th><th>Messages this season</th><th>{"last 14\u00a0d"}</th><th>Last message</th></tr></thead>
              <tbody>{register.map((p) => { const s = STORAGE_STATE[storageKey(p)]; return (
                <tr key={p.id}><td><Actor id={p.id} asProgram /></td><td className="m">{fmtDate(p.registered_at)}</td><td><Actor id={p.owner} /></td><td className="m">{p.status ?? "undeclared"}</td><td className="m"><span aria-hidden="true" style={{ color: s.tone }}>{s.glyph}</span> {s.word}</td><td className="m">{n(p.interactions_in.all)}</td><td className="m">{n(p.interactions_in.current)}</td><td className="m">{p.last_interaction ? fmtDate(p.last_interaction.ts) : "none recorded"}</td></tr>
              ) })}</tbody>
            </table>
            <Link className="rc-more" to="/programs">{n(T.registered_applications - register.length)} more programs<IconArrowRight /></Link>
          </div>
        </section>

        <section className="rc-fold rc-ledger" id="ledger" aria-labelledby="rc-ledger-heading">
          <div className="rc-in">
            <div className="rc-hd"><h2 id="rc-ledger-heading">The data behind this page</h2><Link className="rc-btn" to="/api#sources">Data sources</Link></div>
            <DataTimeline />
            <details className="disclosure mt-6"><summary>What the source doesn’t record</summary><p className="rc-k" style={{ marginTop: 8, maxWidth: "80ch" }}>Method names, amounts paid, replies, outcomes, errors, timing and cause. The source's message rows have fields for the method and the amount, but the producer writes null; there is no reply or result field. Self-calls and unregistered pairs are dropped upstream, so counts are lower bounds. Archived chain evidence covers the recorded block ranges.</p></details>
          </div>
        </section>
      </main>

      <Footer className="px-[var(--pad)]" />
    </div>
  )
}
