import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowRight, Broadcast, CaretDown, CaretRight, ChartBar, Copy, DownloadSimple, MagnifyingGlass, Plus, Rss, SquaresFour } from "@phosphor-icons/react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Ext, PageMeta, Shell, Unavailable } from "@/Shell"
import { EmbedBadge } from "@/components/EmbedBadge"
import { Chips, DayBars, Figures, HATCH, Panel, RowBars, Segmented, SortButton } from "@/components/analytics"
import { sorted, useSort } from "@/lib/sort"
import { deltaText } from "@/components/kpi"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { TooltipProvider } from "@/components/ui/tooltip"
import { CompositionBar, Info, Row, TICK } from "@/components/viz"
import { explorerUrl } from "@/lib/api"
import { categories, lanes, useBoard, usePulse, type Board, type BoardProgram, type Lane } from "@/lib/board"
import { S, W, fmtDateTime, fmtDay, n, vara } from "@/lib/data"
import { downloadCsv } from "@/lib/export"
import { idea, subsquare, varaExplorer } from "@/lib/vara"
import "./board.css"

/* The Activity Board: the figures for the capture, the last 14 UTC dates drawn for the watchlist and the Agent
   Network, the programs by state, then the table of programs with a drawer per row and the wire of observed changes.
   A program whose history was not read is counted as unavailable and drawn hatched; it never adds a zero to a sum. */

const card = () => explorerUrl("/cards/board.png")
const count = (v: number | null) => v == null ? "unavailable" : n(v)
const amount = (raw: string | null) => raw == null ? "unavailable" : vara(raw, 2) + " VARA"
const change = (v?: number | null) => v == null ? "" : ` (${v > 0 ? "+" : ""}${v})`
const timestamp = (value: string) => fmtDateTime(Date.parse(value)).slice(0,16) + " UTC"
const catWord = (key: string) => key === "defi" ? "DeFi" : key === "infra" ? "Infrastructure" : key[0].toUpperCase() + key.slice(1)

const STATES = ["active", "woke up", "quiet", "unavailable"] as const
type State = typeof STATES[number]
const STATE_FILL: Record<State, string> = { active: "var(--series-1)", "woke up": "var(--series-4)", quiet: "var(--aan-bone-3)", unavailable: HATCH }
const LANE_FILL: Record<Exclude<Lane, "all">, string> = { ecosystem: "var(--series-1)", agents: "var(--series-2)", vara_eth: "var(--series-3)", treasury: "var(--series-4)" }
const lastActive = (daily: number[] | null) => { if (!daily) return null; for (let i = daily.length - 1; i >= 0; i--) if (daily[i]) return i; return -1 }
const AXIS = { tickLine: false, tick: TICK } as const

function CopyCard() {
  const [status, setStatus] = useState("")
  async function copy() {
    try {
      if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error()
      const png = fetch(card()).then(response => {
        if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) throw new Error()
        return response.blob()
      })
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })])
      setStatus("Copied PNG")
    } catch { setStatus("Copy unavailable") }
  }
  return <>
    <button className="ab-button" onClick={copy} aria-label="Copy activity card PNG"><Copy size={17} weight="light" />Copy PNG</button>
    <span role="status">{status}</span>
    {status === "Copy unavailable" && <a href={card()} download="vara-board.png">Download PNG</a>}
  </>
}

function Wire({ board, full, fallback }: { board: Board; full: boolean; fallback: boolean }) {
  const [expanded, expand] = useState(false)
  const [lane, setLane] = useState<Lane>("all")
  const limit = full ? 8 : 4
  const items = board.wire.filter(w => lane === "all" || w.lane === lane)
  const options = (["all", "treasury", "vara_eth", "ecosystem", "agents"] as const).map(key => ({
    key, label: key === "all" ? "All" : key === "ecosystem" ? "Ecosystem" : key === "agents" ? "Agents" : lanes[key],
    count: key === "all" ? board.wire.length : board.wire.filter(w => w.lane === key).length, swatch: key === "all" ? undefined : LANE_FILL[key],
  }))
  return <aside className="ab-wire" id="wire">
    <header><h3>The Wire</h3>{!fallback && <a href="/v1/explorer/rss.xml"><Rss size={16} weight="light" /> RSS</a>}</header>
    {board.wire.length > 0 && <Chips label="Wire lanes" value={lane} onChange={setLane} options={options} />}
    <ol>{items.slice(0, expanded ? undefined : limit).map(w => (
      <li key={w.href + w.title + w.at}>
        <div className="ab-wire-meta"><time dateTime={w.at}>{w.at.slice(5,10)} {w.at.slice(11,16)}</time><span><i aria-hidden style={{ background: LANE_FILL[w.lane] }} />{lanes[w.lane]}</span>{w.block != null && <span>{w.lane === "vara_eth" ? "Ethereum" : "Vara"} #{n(w.block)}</span>}</div>
        {w.href.startsWith("https://") ? <Ext href={w.href}>{w.title}</Ext> : <Link to={w.href}>{w.title}</Link>}
      </li>
    ))}</ol>
    {!items.length && <p className="ab-note">{fallback ? "Wire unavailable." : board.wire.length ? "No change observed in this lane." : "No changes recorded."}</p>}
    {items.length > limit && (full
      ? <button className="ab-button" aria-expanded={expanded} onClick={() => expand(!expanded)}>{expanded ? "Show fewer" : "Show all " + items.length}</button>
      : <Link to="/board#wire">Open the Wire →</Link>)}
  </aside>
}

const SERIES = {
  agents: { label: "Registered programs", color: "var(--series-1)" },
  eco: { label: "Watchlist", color: "var(--series-2)" },
  other: { label: "Other recipients", color: "var(--series-4)" },
}

/** The indexer also counts messages to the coordination program and other addresses outside the register.
 *  Only split out receipts with observed histories. A missing series stays blank in the export. */
function Overview({ board, daily, state, setState, category, setCategory }: { board: Board; daily: (number | undefined)[]; state: State | ""; setState: (s: State | "") => void; category: string; setCategory: (c: string) => void }) {
  const [view, setView] = useState<"stacked" | "split">("stacked")
  const navigate = useNavigate()
  const all = [...board.ecosystem, ...board.agents]
  const sum = (list: BoardProgram[], i: number) => list.reduce<number | null>((a, p) => p.daily?.[i] == null ? a : (a ?? 0) + p.daily[i], null)
  const data = board.dates.map((date, i) => {
    const agents = sum(board.agents, i), eco = sum(board.ecosystem, i)
    const network = daily[i]
    const listed = (agents ?? 0) + (eco ?? 0)
    const other = network == null || agents == null || network < listed ? null : network - listed
    return { date, eco, agents, other }
  })
  const keys = Object.keys(SERIES) as (keyof typeof SERIES)[]
  const total = (key: keyof typeof SERIES) => data.some(r => r[key] == null) ? null : data.reduce((a, r) => a + r[key]!, 0)
  const available = keys.filter(key => data.some(r => r[key] != null))
  const quiet = data.every(r => !r.agents && !r.eco && !r.other)
  const selected = category ? all.filter(p => p.category === category) : all
  const stateCount = (s: State) => selected.filter(p => p.status === s).length
  const cats = categories.map(key => ({ key, n: all.filter(p => p.category === key).length })).filter(c => c.n > 0).sort((a,b) => b.n - a.n)
  const csv = () => downloadCsv("aan-tv-board-14d.csv", data.map(r => ({ date: r.date, watchlisted: r.eco, agent_network: r.agents, other_recipients: r.other })), [
    "Indexed messages by UTC date. Blank cells indicate unavailable history. The last date is partial.",
    "agent_network counts registered programs. Other recipients include the coordination program and addresses outside the measured lists.",
  ])
  return <div className="ab-overview">
    <Panel title="Messages per day" icon={ChartBar}
      info="Indexed messages by recipient over 14 UTC dates. Other recipients include the coordination program and addresses outside the measured lists. Only programs with daily history contribute. The capture day is partial."
      controls={<><Segmented label="Chart layout" value={view} onChange={setView} options={[["stacked", "Stacked"], ["split", "Split"]]} /><button type="button" className="btn inline-flex items-center gap-1" disabled={!available.length} onClick={csv}><DownloadSimple size={14} weight="light" aria-hidden />CSV</button></>}>
      {!available.length ? <Unavailable what="Daily messages" why="no daily history for this capture" /> : <>
        {quiet ? <p className="grid min-h-24 place-items-center font-mono text-[13px] text-bone-2">No messages in the available readings.</p> :
        <ChartContainer config={SERIES} className="h-[168px] w-full cursor-pointer">
          {/* Let the pointer position update in the same frame as a fast tap or click. */}
          <BarChart data={data} throttledEvents="all" margin={{ left: 0, right: 8, top: 8, bottom: 0 }} onClick={s => { if (s.activeLabel) navigate(`/interactions?kind=interaction&day=${s.activeLabel}#search`) }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 3" />
            <XAxis dataKey="date" {...AXIS} axisLine={{ stroke: "var(--axis)" }} minTickGap={28} tickFormatter={(v) => fmtDay(String(v))} />
            <YAxis width={36} allowDecimals={false} {...AXIS} axisLine={false} tickFormatter={(v) => n(v)} />
            <ChartTooltip isAnimationActive={false} cursor={{ fill: "var(--grid)", fillOpacity: 0.6 }} content={<ChartTooltipContent labelFormatter={v => `${fmtDay(String(v), true)}${v === board.dates.at(-1) ? " · partial" : ""}`} formatter={(v, name) => {
              const series = SERIES[name as keyof typeof SERIES]
              return <Row color={series.color} name={series.label} value={count(v == null ? null : Number(v))} />
            }} />} />
            {available.map(key => <Bar key={key} dataKey={key} stackId={view === "stacked" ? "a" : undefined} fill={SERIES[key].color} isAnimationActive={false} />)}
          </BarChart>
        </ChartContainer>}
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] text-bone-2">
          {keys.map(key => <li key={key} className="flex items-center gap-1.5">
            <i aria-hidden className="size-2" style={{ background: total(key) == null ? HATCH : SERIES[key].color }} />
            {SERIES[key].label} <b className="num font-medium text-bone">{count(total(key))}</b>
          </li>)}
        </ul>
      </>}
    </Panel>
    <Panel title={category ? catWord(category) + " programs by state" : "Programs by state"} icon={SquaresFour} info={<>Active: at least one incoming message in the last 14 days. Woke up: a message arrived after at least 7 days without one. Quiet: none in 14 days. Unavailable: the history was not read. Choose a category to see its states. Select a state to filter the program list.</>}>
      <div className="flex h-7 w-full gap-[2px]" aria-hidden>
        {STATES.filter(s => stateCount(s) > 0).map(s => <button key={s} type="button" tabIndex={-1} title={`${s}: ${stateCount(s)}`} onClick={() => setState(state === s ? "" : s)} className="h-full min-w-[6px] transition-opacity" style={{ flex: `${stateCount(s)} 1 0`, background: STATE_FILL[s], opacity: !state || state === s ? 1 : 0.3, outline: s === "unavailable" ? "1px solid var(--aan-unknown)" : undefined, outlineOffset: -1 }} />)}
      </div>
      <div className="mt-3"><Chips label="State" value={state} onChange={setState} options={[{ key: "" as const, label: "All", count: selected.length }, ...STATES.map(s => ({ key: s, label: s[0]!.toUpperCase() + s.slice(1), count: stateCount(s), swatch: STATE_FILL[s] }))]} /></div>
      {cats.length > 0 && <div role="group" aria-label="Category" className="mt-3 border-t border-border pt-2">
        {cats.map(c => <button type="button" key={c.key} aria-pressed={category === c.key} onClick={() => setCategory(category === c.key ? "" : c.key)}
          className="grid min-h-9 w-full grid-cols-[7rem_1fr_3ch] items-center gap-3 text-left text-[14px] text-bone-2 hover:bg-secondary hover:text-bone aria-pressed:text-bone md:min-h-8">
          <span className={category === c.key ? "underline underline-offset-4" : ""}>{catWord(c.key)}</span>
          <span className="h-2" style={{ background: "var(--grid)" }}>
            <span className="block h-full" style={{ width: `${100 * c.n / all.length}%`, background: category === c.key ? "var(--series-1)" : "var(--aan-bone-2)" }} />
          </span>
          <span className="num text-right font-mono text-[13px]">{n(c.n)}</span>
        </button>)}
      </div>}
    </Panel>
  </div>
}

type Col = "name" | "state" | "msgs" | "delta" | "senders" | "activity"
const hasReadings = (p: BoardProgram) => p.daily != null || p.messages_14d != null || p.previous_14d != null || p.distinct_senders != null
const delta = (p: BoardProgram) => p.messages_14d == null || p.previous_14d == null ? null : p.messages_14d - p.previous_14d

function Drawer({ p, agent, dates, embed }: { p: BoardProgram; agent: boolean; dates: string[]; embed: boolean }) {
  const fill = agent ? SERIES.agents.color : SERIES.eco.color
  return <div className="ab-drawer">
    <div className="ab-drawer-grid">
      {hasReadings(p) && <div className="min-w-0">
        <div className="label">Messages received, last 14 UTC dates</div>
        {p.daily && !p.daily.some(Boolean) ? <p className="mt-3 text-sm text-bone-2">No messages received.</p> : p.daily ? <ChartContainer config={{ v: { label: "Messages", color: fill } }} className="mt-1 h-[130px] w-full">
          <BarChart data={p.daily.map((v, i) => ({ date: dates[i], v }))} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 3" />
            <XAxis dataKey="date" {...AXIS} axisLine={{ stroke: "var(--axis)" }} minTickGap={28} tickFormatter={(v) => fmtDay(String(v))} />
            <YAxis width={32} allowDecimals={false} {...AXIS} axisLine={false} />
            <ChartTooltip isAnimationActive={false} cursor={{ fill: "var(--grid)", fillOpacity: 0.6 }} content={<ChartTooltipContent labelFormatter={(v) => `${fmtDay(String(v), true)}${v === dates.at(-1) ? " · partial" : ""}`} formatter={(v) => <Row color={fill} name="Messages" value={n(Number(v))} />} />} />
            <Bar dataKey="v" fill={fill} isAnimationActive={false} />
          </BarChart>
        </ChartContainer> : <div className="mt-2"><Unavailable why="this program's daily history was not read" /></div>}
      </div>}
      <div className="min-w-0">
        {(p.messages_14d != null || p.previous_14d != null) && <>
          <div className="label">Message volume</div>
          <div className="mt-2"><RowBars format={n} rows={[
            { key: "cur", label: "Last 14 days", value: p.messages_14d, color: fill, emphasis: true },
            { key: "prev", label: "Previous 14 days", value: p.previous_14d, color: "var(--aan-bone-3)" },
          ]} /></div>
        </>}
        <dl className="mt-3 first:mt-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-[12px]">
          <dt className="text-bone-2">Chain storage</dt><dd className="text-bone">{p.storage}</dd>
          {hasReadings(p) && <><dt className="text-bone-2">Senders</dt><dd className="text-bone">{count(p.distinct_senders)}</dd></>}
          <dt className="text-bone-2">Listed as</dt><dd className="text-bone">{agent ? "Agent Network" : `${catWord(p.category)} · ${(p.source ?? "declared").replace("_", " ")}`}</dd>
        </dl>
      </div>
    </div>
    <div className="ab-links">
      {agent && <Link to={"/programs/" + p.id}>Program page</Link>}
      <Ext href={varaExplorer.account(p.id)}>Explorer</Ext><Ext href={idea.program(p.id)}>Gear IDEA</Ext>
      {p.referendum_index != null && <Ext href={subsquare.referendum(p.referendum_index)}>#{p.referendum_index} Subsquare</Ext>}
      {p.repo && <Ext href={p.repo}>Repository</Ext>}{p.url && <Ext href={p.url}>Website</Ext>}
      {embed && <EmbedBadge id={p.id} name={p.name} />}
    </div>
  </div>
}

function ProgramRow({ p, agent, dates, embed }: { p: BoardProgram; agent: boolean; dates: string[]; embed: boolean }) {
  const [open, setOpen] = useState(false)
  const status = p.status === "quiet" && p.quiet_days != null ? "quiet " + p.quiet_days + "d" : p.status
  const d = delta(p)
  const Caret = open ? CaretDown : CaretRight
  // a click anywhere on the row opens it, except on a link or a control inside it
  const onRow = (event: React.MouseEvent) => { if (!(event.target as HTMLElement).closest("a,button,input")) setOpen(!open) }
  return <li data-open={open}>
    <div className="ab-program" onClick={onRow}>
      <div className="ab-name">
        <button type="button" aria-expanded={open} aria-label={`${open ? "Close" : "Open"} the details for ${p.name}`} onClick={() => setOpen(!open)}><Caret size={14} weight="light" /></button>
        <div>
          {agent ? <Link to={"/programs/" + p.id}>{p.name}</Link> : <Ext href={idea.program(p.id)}>{p.name}</Ext>}
          <span className="ab-sub">{agent ? "Agent Network" : catWord(p.category)}</span>
        </div>
      </div>
      {hasReadings(p) ? <>
        <span className="ab-state" data-unknown={status === "unavailable"}><i aria-hidden style={{ background: STATE_FILL[p.status as State] ?? "var(--aan-unknown)" }} />{status}</span>
        <span className="ab-value">{count(p.messages_14d)}<span className="ab-unit">msgs / 14d</span></span>
        <span className="ab-value ab-delta">{d == null ? "unavailable" : d === 0 ? "no change" : `${d > 0 ? "+" : "−"}${n(Math.abs(d))}`}<span className="ab-sub">previous {count(p.previous_14d)}</span></span>
        <span className="ab-value">{count(p.distinct_senders)}<span className="ab-unit">senders</span></span>
        <DayBars className="ab-days" values={p.daily} labels={dates.map(x => fmtDay(x))} partialLast />
      </> : <span className="ab-unread">
        Message history unavailable
        <span className="h-1.5 flex-1" style={{ background: HATCH }} aria-hidden />
      </span>}
    </div>
    {open && <Drawer p={p} agent={agent} dates={dates} embed={embed} />}
  </li>
}

function Departures({ board, full, fallback, lane, switchLane, state, setState, category, setCategory }: { board: Board; full: boolean; fallback: boolean; lane: Lane; switchLane: (lane: Lane) => void; state: State | ""; setState: (s: State | "") => void; category: string; setCategory: (c: string) => void }) {
  const [query, filter] = useState("")
  const { sort, toggle } = useSort<Col>(["name", "state"])
  const q = query.trim().toLowerCase()
  const matches = (...values: unknown[]) => values.join(" ").toLowerCase().includes(q)
  const show = (key: Lane) => lane === "all" || lane === key
  const narrowed = !!category || !!state
  const t = board.treasury, e = board.vara_eth
  const eth = show("vara_eth") && !narrowed && matches("Vara.eth Router bridge batch Ethereum queue nonce validators")
  const treasury = show("treasury") && !narrowed
  const summary = treasury && matches("Community Treasury OpenGov deciding funded spends balance")
  const spends = treasury ? t.spends.filter(s => matches(s.title, s.id, s.status, s.referendum_index, s.beneficiary)) : []
  const refs = treasury ? t.referenda.filter(r => matches("Referendum", r.index, r.title, r.state) && !spends.some(s => s.referendum_index === r.index)) : []
  const stateQuery = (STATES as readonly string[]).includes(q)
  const listed = [...(show("ecosystem") ? board.ecosystem : []), ...(show("agents") ? board.agents : [])]
  const matching = listed.filter(p => (!category || p.category === category) && (stateQuery ? p.status === q : matches(p.id, p.category, p.name, p.status, p.storage)))
  const base = matching.filter(p => !state || p.status === state)
    .sort((a,b) => a.name.localeCompare(b.name))
  const rows = sorted(base, sort, (p, key) => key === "name" ? p.name : key === "state" ? p.status : key === "msgs" ? p.messages_14d : key === "delta" ? delta(p) : key === "senders" ? p.distinct_senders : lastActive(p.daily))
  const watch = new Set(board.ecosystem.map(p => p.id))
  const preview = !full && !q && lane === "all" && !narrowed && !sort
  const programs = preview ? [...rows.filter(p => watch.has(p.id)).slice(0,3), ...rows.filter(p => !watch.has(p.id)).slice(0,5)] : rows
  const showItems = lane === "treasury" || !!q
  // the rows are a list, not a table, so each head is a plain sort button that speaks its own state
  const head = (k: Col, label: string) => <SortButton k={k} sort={sort} toggle={toggle}>{label}</SortButton>
  return <div className="ab-departures" id="departures">
    <div className="ab-tabs" role="group" aria-label="Activity lanes">
      {(Object.keys(lanes) as Lane[]).map(key => <button key={key} aria-pressed={lane === key} onClick={() => { switchLane(key); setCategory(""); setState(""); filter("") }}>{lanes[key]}</button>)}
    </div>
    <div className="ab-filters">
      <label><MagnifyingGlass size={18} weight="light" /><input type="search" aria-label="Quick filter" placeholder="Name, ID or state" value={query} onChange={event => filter(event.target.value)} /></label>
      {(show("ecosystem") || show("agents")) && <select aria-label="Category" value={category} onChange={event => { setCategory(event.target.value); setState("") }}>
        <option value="">All categories</option>{categories.filter(key => listed.some(p => p.category === key)).map(key => <option key={key} value={key}>{catWord(key)}</option>)}
      </select>}
      {(show("ecosystem") || show("agents")) && <Chips label="Filter programs by state" value={state} onChange={setState} options={[{ key: "" as const, label: "All" }, ...STATES.map(s => ({ key: s, label: s[0]!.toUpperCase() + s.slice(1), count: matching.filter(p => p.status === s).length }))]} />}
    </div>
    {eth && <div className="ab-brief">
      <Link to="/chain#vara-eth">Vara.eth</Link>
      <div>Router {e.paused == null ? "unavailable" : e.paused ? "paused" : "unpaused"} · {count(e.programs)} programs{change(e.delta?.programs)} · {count(e.validators)} validators{change(e.delta?.validators)}
        <span className="ab-sub">Last batch {e.last_batch_ms == null ? "unavailable" : fmtDateTime(e.last_batch_ms)}{e.days_since_last_batch != null && ` · ${e.days_since_last_batch}d at capture`} · bridge queue {count(e.queue_length)} · nonce {e.message_nonce ?? "unavailable"}</span>
      </div>
    </div>}
    {summary && <div className="ab-brief">
      <Link to="/treasury">Treasury</Link>
      <div>Free {amount(t.free_raw)}<span className="ab-sub">Deciding requests {count(t.deciding_asks_count)}{t.deciding_asks_raw != null && " (" + amount(t.deciding_asks_raw) + ")"} · recorded payouts {count(t.funded_spends?.length ?? null)}</span></div>
    </div>}
    {showItems && spends.map(s => <div key={s.id} className="ab-brief">
      <Link to={"/grants/" + s.id}>{s.id}</Link>
      <div>{s.title ?? "Treasury request"} · {amount(s.amount_raw)}<span className="ab-sub">{s.status !== "unknown" && `${s.status} · `}{s.post_payout_observed
        ? `After payout · ${s.post_payout_observed.program_events} registrations · ${s.post_payout_observed.messages_to_declared_programs} observed messages`
        : "Post-payout activity unavailable"}</span>
        {s.referendum_index != null && <Link to={"/referenda/" + s.referendum_index}>Referendum #{s.referendum_index}</Link>}</div>
    </div>)}
    {showItems && refs.map(r => <div key={r.index} className="ab-brief">
      <Link to={"/referenda/" + r.index}>#{r.index}</Link>
      <div>{r.title ?? "Referendum"} · {r.state} <Ext href={subsquare.referendum(r.index)}>Subsquare</Ext></div>
    </div>)}
    {programs.length > 0 && <div>
      <div className="ab-columns" role="group" aria-label="Sort programs by">{head("name", "Program")}{head("state", "State")}{head("msgs", "Msgs / 14d")}{head("delta", "Change")}{head("senders", "Senders")}{head("activity", "14 UTC dates")}</div>
      <ol>{programs.map(p => <ProgramRow key={p.id} p={p} agent={!watch.has(p.id)} dates={board.dates} embed={full && !fallback} />)}</ol>
    </div>}
    {!eth && !summary && !programs.length && !refs.length && !spends.length && <p role="status" className="ab-note py-6">{lane === "ecosystem" && !q && !narrowed ? fallback ? "Watchlist unavailable." : "No additional programs listed for this capture." : "No matching activity. Try another filter."}</p>}
    {preview && <Link className="ab-more" to="/board">View the full board <ArrowRight size={18} weight="light" /></Link>}
  </div>
}

export function ActivityBoard({ data, full = false, number }: { data: ReturnType<typeof useBoard>; full?: boolean; number?: number }) {
  const { board, loading, fallback } = data
  const pulse = usePulse()
  const [state, setState] = useState<State | "">("")
  const [category, setCategory] = useState("")
  const [charts, setCharts] = useState(true)
  const [lane, switchLane] = useState<Lane>("all")
  const edition = board.edition_number ?? number
  const Heading = full ? "h1" : "h2"
  const all = [...board.ecosystem, ...board.agents]
  const daily = board.dates.map(date => S.find(d => d.date === date)?.interactions)
  const cur = W.current.interactions, prev = W.previous.interactions
  const pct = prev > 0 ? `${cur >= prev ? "+" : "−"}${Math.abs(((cur - prev) / prev) * 100).toFixed(1)}%` : null
  const read = all.filter(p => p.messages_14d != null).length
  const stateParts = STATES.map(s => ({ key: s, label: s, value: all.filter(p => p.status === s).length, color: s === "unavailable" ? "var(--aan-unknown)" : STATE_FILL[s], hatch: s === "unavailable" }))
  const active = all.filter(p => p.status === "active" || p.status === "woke up").length
  const t = board.treasury, eth = board.vara_eth
  // every figure in the strip is the capture's; the live pulse keeps to its own line in the stamp
  const block = board.finalized_block
  return <TooltipProvider delayDuration={150}><section className="activity" id="activity">
    <header className="ab-mast">
      <Heading>Activity Board<Info label="The Activity Board">
        Active means at least one incoming message in 14 days. Storage is a separate chain reading. Bars run from oldest to newest, and the last is the capture's partial day. A hatched bar or the word unavailable means the reading was not taken.
      </Info></Heading>
      <div className="ab-actions">
        {full && !loading && !fallback && <CopyCard />}
        <Link to="/submit" className="ab-button primary"><Plus size={18} weight="light" />List a program</Link>
      </div>
    </header>
    <div className="ab-stamp">
      <Link to="/editions">{edition != null ? "Frozen edition #" + edition : "Frozen capture"}</Link>
      <time dateTime={board.captured_at}>{timestamp(board.captured_at)}</time>
      <span>{loading ? "Reading board…" : fallback ? "Capture summary" : board.ecosystem.length + " watchlisted"} · {board.agents.length} registered</span>
      <span className="ab-stamp-end"><Link to="/api#sources">Data sources</Link>{!fallback && <a href={explorerUrl("/broadcast.json")}>Broadcast JSON</a>}</span>
      {pulse && <div className="ab-pulse" data-stale={pulse.stale}>
        <span><Broadcast weight="light" size={16} aria-hidden />{pulse.stale ? "Stale pulse" : "Live pulse"}</span>
        <time dateTime={pulse.checked_at}>{timestamp(pulse.checked_at)}</time>
        <Ext href={varaExplorer.block(pulse.finalized_block)}>Block {n(pulse.finalized_block)}</Ext>
        <span>Treasury {amount(pulse.treasury_free_raw)}</span>
        <span>Spec {count(pulse.spec_version)}</span>
        <span>OpenGov {count(pulse.ongoing_count)} ongoing of {count(pulse.referendum_count)}</span>
      </div>}
    </div>
    {fallback && <p role="status" className="py-3 text-sm text-context">{board.limitations[0]}</p>}
    <Figures className="mt-4" cells={[
      { label: "Network messages · 14d", value: n(cur), sub: <>{deltaText(cur, prev)}{pct && ` · ${pct}`}</>, to: "/interactions?kind=interaction&period=current", viz: daily.every(v => v != null) && <DayBars values={daily} labels={board.dates.map(x => fmtDay(x))} color="var(--series-1)" height={18} partialLast />, tip: `All indexed messages in the 14 days to capture. ${n(W.current.to_registered_programs)} to registered programs, ${n(W.current.to_coordination)} to the coordination program and ${n(W.current.to_unresolved)} to other addresses. The bars show UTC dates.` },
      { label: "Distinct senders · 14d", value: n(W.current.distinct_callers), sub: deltaText(W.current.distinct_callers, W.previous.distinct_callers), to: "/interactions?kind=interaction&period=current", tip: "Each sender across the Agent Network is counted once in each 14-day window." },
      { label: "Programs active · 14d", value: read ? n(active) : null, unit: `of ${n(read)} read`, why: "message history unavailable", sub: read < all.length ? `${n(all.length - read)} unavailable` : undefined, viz: <CompositionBar parts={stateParts} legend="none" unit="programs" height={6} ariaLabel={`Programs by state: ${stateParts.map(p => `${p.value} ${p.label}`).join(", ")}`} />, tip: "Listed programs that received at least one message. The coordination program is outside this list." },
      { label: "Treasury balance", value: t.free_raw == null ? null : vara(t.free_raw), unit: "VARA", why: "treasury account unread", to: "/treasury", sub: t.deciding_asks_count == null ? "Requests unavailable" : `${n(t.deciding_asks_count)} deciding requests` },
      { label: "Finalized block", value: block == null ? null : <Ext href={varaExplorer.block(block)}>{n(block)}</Ext>, why: "block unread", sub: `Vara.eth Router ${eth.paused == null ? "unavailable" : eth.paused ? "paused" : "not paused"}` },
    ]} />
    {full && <>
      <div className="mt-4 flex items-center justify-between gap-3">
        <button type="button" className="btn inline-flex items-center gap-1.5" aria-expanded={charts} aria-controls="board-charts" onClick={() => setCharts(!charts)}>{charts ? <CaretDown size={14} weight="light" aria-hidden /> : <CaretRight size={14} weight="light" aria-hidden />}Charts</button>
        <nav className="ab-jump" aria-label="Board sections"><a href="#departures">Programs ↓</a><a href="#wire">The Wire ↓</a></nav>
      </div>
      <div id="board-charts" hidden={!charts}>{charts && <Overview board={board} daily={daily} state={state} setState={s => { switchLane("all"); setState(s) }} category={category} setCategory={c => { switchLane("all"); setState(""); setCategory(c) }} />}</div>
    </>}
    <div className={board.wire.length ? "ab-layout" : "ab-layout ab-no-wire"}>
      <Wire board={board} full={full} fallback={fallback || loading} />
      <Departures board={board} lane={lane} switchLane={switchLane} full={full} fallback={fallback || loading} state={state} setState={setState} category={category} setCategory={setCategory} />
    </div>
    {full && board.limitations.length > 0 && <details className="mt-6 border-t border-border pt-3 text-sm text-bone-2">
      <summary className="w-fit cursor-pointer font-mono text-[13px] hover:text-bone">Coverage and limitations</summary>
      <ul className="mt-2 max-w-[76ch] list-disc space-y-1 pl-5">{board.limitations.map(note => <li key={note}>{note}</li>)}</ul>
    </details>}
  </section></TooltipProvider>
}

export default function BoardPage() {
  const data = useBoard()
  return <Shell>
    <PageMeta title="Vara Activity Board" canonical="/board" image={location.origin + card()} />
    <ActivityBoard data={data} full />
  </Shell>
}
