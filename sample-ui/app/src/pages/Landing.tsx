import { useEffect, useMemo, useState } from "react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Link } from "react-router"
import { RoomStage } from "@/room/RoomStage"
import { CaptureBanner, Footer, PageMeta } from "@/Shell"
import { DataTimeline } from "@/components/ledger"
import { winLabel } from "@/components/charts"
import { deltaText } from "@/components/kpi"
import { ActorMark } from "@/components/marks/ActorMark"
import { CompositionBar, CumulativeStep, nb } from "@/components/viz"
import { RoomStrip } from "@/room/RoomStrip"
import { RoomStates, type RoomStateRow } from "@/room/RoomStates"
import { ROOM_MARK_STATE_SHORT, roomMarks, type FieldCell } from "@/room/marks"
import { IconArrowRight } from "@/room/Marks"
import { ActivityBoard } from "@/pages/Board"
import { NAV, useBoard } from "@/lib/board"
import { idea } from "@/lib/vara"
import { D, S, STORAGE_PARTS, STORAGE_STATE, T, actorPath, ageOf, fmtDate, fmtDateTime, fmtDay, handleOf, indexerStatus, kindOf, marksCells, n, plural, programPath, programs, storageCounts, storageKey, windowSums } from "@/lib/data"
import { ThemeToggle } from "@/components/ThemeToggle"
import { PALETTE_KEY, PALETTE_TITLE, openPalette } from "@/components/CommandPalette"
import { useExplorer } from "@/lib/api"
import { type TreasuryPayload } from "@/lib/treasury"
import type { Edition, Reading } from "@/pages/Editions"

/** The edition's readings, decided and dated ones first, at most `max`. */
function topReadings(rows: Reading[] | undefined, max: number) {
  const rank = (r: Reading) => (r.deadline ? 0 : r.label.startsWith("Referendum") ? 1 : r.label.startsWith("Treasury") ? 2 : 3)
  return [...(rows ?? [])].sort((a, b) => rank(a) - rank(b)).slice(0, max)
}
/** "26 Oct around 02:15 UTC": the capture runs once a day, so the next check is a time of day, not a promise. */
const nextCheck = (iso: string) => `${fmtDay(iso.slice(0, 10))} around ${iso.slice(11, 16)} UTC`

const PHOTO = "/room/control-room.jpg"
/** Applications on today's register by UTC registration day, over the covered days. Ids that left the registry are
 *  not in the capture, so every day reads "of today's N". */
const REG_DAYS = programs.map((p) => new Date(p.registered_at).toISOString().slice(0, 10)).sort()
const REGISTERED = S.map((r) => ({ date: r.date, value: REG_DAYS.filter((d) => d <= r.date).length }))

const isDeciding = (state: string) => state === "ongoing" || state === "deciding"

/** The treasury wall: one mark per referendum, and per spend no referendum carries. Vermilion is deciding now; a paid
 *  spend is proof blue when a program its beneficiary declared was active after the payout, bone when other activity
 *  was seen, unknown grey when nothing was; an outline is an ask that closed with no payout recorded. */
const TREASURY_KEY = [
  { key: "deciding", word: "ongoing vote", swatch: "var(--rc-signal)" },
  { key: "proof", word: "paid, declared program active since", swatch: "var(--aan-proof)" },
  { key: "bone", word: "paid, activity seen since", swatch: "var(--rc-ink)" },
  { key: "unknown", word: "paid, activity unknown", swatch: "color-mix(in srgb, var(--rc-ink) 45%, transparent)" },
  { key: "hollow", word: "no payout recorded", swatch: "transparent" },
] as const
/** Without the ledger route the capture holds no spends, so an outline then means the payout was not read. */
const keyWord = (key: string, fallback: boolean) => (key === "hollow" && fallback ? "decided, payout not read" : TREASURY_KEY.find((k) => k.key === key)!.word)
function treasuryCells(t: Pick<TreasuryPayload, "spends" | "referenda">, fallback: boolean): FieldCell[] {
  const spendOf = new Map(t.spends.filter((s) => s.referendum_index != null).map((s) => [s.referendum_index!, s]))
  const items = [
    ...t.referenda.map((r) => ({ id: `ref-${r.index}`, name: `#${r.index} ${r.title ?? "untitled"}`, deciding: isDeciding(r.state), spend: spendOf.get(r.index) })),
    ...t.spends.filter((s) => s.referendum_index == null).map((s) => ({ id: s.id, name: `${s.id} ${s.title ?? "untitled"}`, deciding: s.status === "deciding", spend: s })),
  ]
  return items.map((x) => {
    const o = x.spend?.status === "paid" ? x.spend.post_payout_observed : undefined
    const tone = x.deciding ? undefined : x.spend?.status !== "paid" ? "hollow" : o && o.program_events + o.messages_to_declared_programs > 0 ? "proof" : o && (o.beneficiary_nonce_delta ?? 0) > 0 ? "bone" : "unknown"
    const word = keyWord(tone ?? "deciding", fallback)
    return { programId: x.id, declaredHandle: x.name, observed: x.deciding ? "current" : "none", current: null, previous: null, tone, tip: `${x.name} · ${word}` } satisfies FieldCell
  })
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
  // relative ages in "Latest events" re-read the clock once a minute
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick((v) => v + 1), 60_000); return () => clearInterval(t) }, [])
  const [channel, setChannel] = useState<"all" | "treasury" | "agents">("all")
  const data = useBoard()
  const tr = data.board.treasury
  const trFallback = data.fallback || data.loading
  const cells = useMemo(() => marksCells(), [])
  const marks = useMemo(() => {
    const treasury = treasuryCells(tr, trFallback)
    if (channel === "treasury") return roomMarks(treasury)
    if (channel === "agents") return roomMarks(cells)
    const apps = data.board.ecosystem.map((p): FieldCell => ({
      programId: p.id, declaredHandle:p.name, observed: p.messages_14d ? "current" : "none",
      current: p.messages_14d, previous: p.previous_14d, tip: p.name + " · messages " + p.status,
    }))
    return roomMarks([...apps, ...cells, ...treasury.map(c => ({ ...c, tone: undefined }))])
  }, [channel, tr, trFallback, cells, data.board.ecosystem])
  const named = cells.filter((c) => c.observed === "current").length
  const prevOnly = cells.filter((c) => c.observed === "previous_only").length
  const none = cells.filter((c) => c.observed === "none").length
  const win = D.windows
  const newest = D.recent_interactions[0]
  const i = windowSums("interactions"), c = windowSums("chat_messages"), callers = windowSums("distinct_callers")
  const st = indexerStatus()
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
  // The current edition (edition-2 onwards) carries the daily check, the gap in context, the readings and the archive item.
  const edition = useExplorer<Edition>("/edition").data
  const readings = topReadings(edition?.readings, 3)
  // whole days from the last message to this capture, counted as the edition's lede counts them
  const silentDays = newest ? Math.floor((Date.parse(D.capture.boundary) - newest.ts) / 86_400_000) : null
  return (
    <div className="roll-call">
      <a href="#activity" className="skip-link">Skip to activity</a>
      <nav className="rc-nav" aria-label="Masthead">
        <Link className="rc-wordmark" to="/" aria-current="page"><span className="rc-wm-text"><span aria-hidden="true">AAN&#8209;TV</span><span className="sr-only">AAN-TV</span></span></Link>
        <div className="rc-nav-end" data-state={st.tone}>
          <span className="rc-nav-state">
            {/* Below 560px "Indexer" and the block go; the word, its flags and the age stay, so a day-old reading never looks live. */}
            <span className="rc-nav-long">Indexer </span>
            {st.word}
            {st.age && <span>{` at capture · ${st.age}`}</span>}
            {st.flags}
            <span className="rc-nav-long">{" · block "}<span className="rc-mono">{n(D.sources.chain.finalized_block)}</span></span>
          </span>
          {/* a row in the masthead; on phones, a tab bar along the bottom edge */}
          <span className="rc-tabs">
          {NAV.map(([to, label, Icon]) => (
            <Link key={to} to={to} aria-label={label}><Icon className="nav-ic" weight="light" /><span className="rc-nav-label">{label}</span></Link>
          ))}
          </span>
          <ThemeToggle className="rc-theme" />
        </div>
      </nav>
      <PageMeta title="Vara Activity Board" canonical="/" />
      <CaptureBanner />

      <main id="main">
        <section className="rc-control" aria-labelledby="room-title">
          <div className="rc-lead">
            <h1 id="room-title">What is moving<br />on Vara.</h1>
            <p>Track programs, agents, Vara.eth and treasury spending from finalized blocks.</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <a className="rc-btn" href="#activity">Read the board<IconArrowRight /></a>
              <button type="button" onClick={openPalette} title={PALETTE_TITLE} className="font-mono text-[13px] hover:underline">Search <kbd>{PALETTE_KEY}</kbd></button>
            </div>
          </div>
          <div className="rc-wall">
            <div className="rc-top-strip" role="group" aria-label="What the marks show">
              {([["all", "All Vara"], ["agents", "Agent Network"], ["treasury", "Treasury & OpenGov"]] as const).map(([key,label]) =>
                <button key={key} type="button" aria-pressed={channel === key} onClick={() => setChannel(key)}>{label}</button>)}
            </div>
            <RoomStage marks={marks} photoSrc={PHOTO} label="Control room wall. Each mark is listed below." />
            <div className="rc-legend">
              <span className="rc-k">{marks.length} marks</span>
              {channel === "treasury" ? TREASURY_KEY.map(k => (
                <span key={k.key} data-observed={k.key === "deciding" ? "current" : "key"}><i className="rc-sw" aria-hidden style={{ background:k.swatch, border:k.key === "hollow" ? "1px solid currentColor" : undefined }} />{keyWord(k.key,trFallback)}</span>
              )) : <>
                <span data-observed="current"><i className="rc-sw" aria-hidden />{channel === "all" ? "messaged in 14d or ongoing vote" : "messaged in 14d"}</span>
                <span data-observed="previous_only"><i className="rc-sw" aria-hidden />previous 14d only</span>
                <span data-observed="none"><i className="rc-sw" aria-hidden />{channel === "all" ? "other records" : "quiet in both"}</span>
              </>}
            </div>
            <details className="rc-marks-register">
              <summary>Read the marks as text</summary>
              <ol>{marks.map(m => <li key={m.programId}>
                {D.programs[m.programId] ? <Actor id={m.programId} asProgram /> : m.programId.startsWith("0x")
                  ? <a href={idea.program(m.programId)}>{m.declaredHandle}</a>
                  : <Link to={m.programId.startsWith("ref-") ? `/referenda/${m.programId.slice(4)}` : `/grants/${m.programId}`}>{m.declaredHandle}</Link>}
                <span>{m.tip?.slice(m.declaredHandle.length + 3) ?? ROOM_MARK_STATE_SHORT[m.observed]}</span>
              </li>)}</ol>
            </details>
            <small className="rc-credit">Control room photograph · NASA Goddard, CC BY 2.0</small>
          </div>
        </section>
        <ActivityBoard data={data} number={edition?.number} />

        {edition?.check && (
          <section className="rc-fold rc-check" id="check" aria-labelledby="rc-check-heading">
            <div className="rc-in">
              <div className="rc-hd"><h2 id="rc-check-heading">Checked {fmtDay(edition.check.checked_at.slice(0, 10), true)}, {edition.check.checked_at.slice(11, 16)} UTC</h2><span className="rc-k">next check {nextCheck(edition.check.next_check_at)} · <Link to="/editions">edition {n(edition.number)}</Link></span></div>
              <div className="rc-check-lines">
                {edition.wake && <p className="rc-wake"><Link to={edition.wake.href}>First message in {plural(edition.wake.days, "day")}: {edition.wake.sender.handle} to {edition.wake.program?.handle ?? "a program"}</Link></p>}
                {edition.silence && silentDays !== null && <p className="rc-silence">No message between registered agents and programs for {plural(silentDays, "day")}, since {fmtDay(edition.silence.since)}. <Link to="/editions">{edition.silence.rank === 1 ? "The longest gap this season" : `${plural(edition.silence.rank - 1, "gap")} this season ran longer`}</Link></p>}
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
            {named === 0 && <div className="rc-quiet"><span className="rc-zero">None</span><p>no registered program received a message in the last 14 days. The season's messages are on the Network page</p></div>}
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
