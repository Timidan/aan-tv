import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Logo } from "@/components/Logo"
import { headline } from "@/components/vara"
import { Ago, Moment, Sum as Rounded } from "@/components/live"
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { Party, fmtBlock, learn, nameOf, useNames, useNamesRead } from "@/components/between"
import { Messages } from "@/components/messages"
import { OverTime, everyName } from "@/components/over-time"
import { LONG, SpanChoice, useSpan } from "@/components/span"
import { Term } from "@/components/Term"
import { Stands, carries } from "@/components/waiting/parts"
import { READING, list as inWords, wholeReading, whenOf } from "@/components/waiting/words"
import { A, Button, Choice, Columns, Copy, Facts, Jump, Meter, PageHead, Panel, Skeleton, Table, Unavailable, Word, Zero } from "@/look"
import { STORAGE_STATE, agentPath, fmtDay, fmtTime, n, plural, short, sumTip } from "@/lib/data"
import { useLive, useTogether, type Activity, type AddressView, type BridgeTransfer, type Deeds, type Hex, type LiveMessage, type LiveProgram, type LiveStatus, type Pairs, type Rows, type ValidatorEra, type Validators, type Waiting, type WaitingList } from "@/lib/live"
import { STATES, eras } from "@/lib/plain"
import { subscan } from "@/lib/vara"
import { Bad, Got } from "./network/panels"
import { faults } from "./network/say"
import { Ask } from "./programs/Ask"
import { doesWhat, onlyMade } from "./programs/heads"
import { STATUS, usePages } from "./programs/pages"
import { known as knownDeed } from "./programs/sentence"
import { Id, InterfaceText, Sum } from "./programs/shared"
import { poolHead, poolRows, shareRows } from "./staking/Pools"
import "./message.css"

type Read<T> = ReturnType<typeof useLive<T>>
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const spoken = (method: string) => upper(method.split(".").at(-1)!.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase())
/** When a block was made: exact enough inside the blocks read, a month for the older ones. */
const dayOf = (s: LiveStatus | null, block: number) => {
  if (s?.first == null || s.head === null || s.first_ts === null || s.head_ts === null || s.head === s.first) return `at block ${fmtBlock(block)}`
  const ts = s.first_ts + (block - s.first) * (s.head_ts - s.first_ts) / (s.head - s.first)
  return block >= s.first ? `about ${fmtDay(ts, true)}` : `about ${new Date(ts).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}`
}

/** `/address/:id`: a wallet or a validator. A program and an agent of the season have pages of their own. */
export default function AddressPage() {
  const asked = useParams().id ?? "", { search, hash } = useLocation(), read = useLive<AddressView>(`/address/${encodeURIComponent(asked)}`), got = read.fresh ? read.data : null
  if (got?.kind === "program") return <Navigate replace to={`/programs/${got.id}${search}${hash}`} />
  if (got && agentPath(got.id)) return <Navigate replace to={`${agentPath(got.id)}${search}${hash}`} />
  if (got) return <OneThing key={got.id} id={got.id} read={read} crumb={["Activity", "/board"]} />
  return (
    <Shell>
      <PageMeta title="Address" canonical={`/address/${asked}`} noindex />
      <Crumb items={[["AAN-TV", "/"], ["Activity", "/board"], "Address"]} />
      {read.status === 400 ? <PageHead title="That is not a Vara address." sub="An address is 0x and then 64 characters, 0 to 9 and a to f, or about 48 letters and figures as wallets show it." />
        : read.error ? <><PageHead title="This address could not be read just now." /><Unavailable what="The address" why={read.error} /></>
        : <Waits />}
    </Shell>
  )
}
/** The place of a page of one thing while it is read. */
export const Waits = () => <div role="status"><span className="sr-only">Reading</span><PageHead title={<Skeleton w="min(100%, 20em)" h={38} />} sub={<Skeleton w="min(100%, 26em)" h={62} />} /><div className="lk-grid"><Skeleton className="ms-half" h={400} /><Skeleton className="ms-half" h={400} /></div></div>

/** What the agents' season holds of an address, shown beside what it does now. */
export interface Season { name: string; /** what it is in a line */ what: ReactNode; head: string; used: ReactNode; /** whether it had a message in the last 30 days */ live: boolean; ids: string[]; links?: ReactNode; meta: { description?: string; image: string; canonical: string }; panels: ReactNode }
const LIVE_IDS = ["waiting", "bridge"]

/** The page of one address: what it is, its messages over time, what they were, with whom, and what else the chain holds of it. */
export function OneThing({ id, asProgram = false, read, crumb, season }: { id: Hex; asProgram?: boolean; read: Read<AddressView>; crumb: [string, string]; season?: Season }) {
  const { hash } = useLocation(), [params, setParams] = useSearchParams(), [chosen, setSpan] = useSpan("30"), at = hash.slice(1), picked = params.get("show")
  const now = !season || picked === "now" || (picked !== "season" && !season.ids.includes(at) && (LIVE_IDS.includes(at) || season.live))
  const num = (k: string) => { const x = Number(params.get(k)); return Number.isInteger(x) && x > 0 ? x : null }, from = num("from"), to = num("to"), stretch = from !== null && to !== null && to >= from
  const time = stretch ? `from=${from}&to=${to}` : `days=${chosen}`, v = read.data, p = v?.program ?? null
  const askedDeeds = useLive<Deeds>(now ? `/deeds?${time}&address=${id}` : null), askedPairs = useLive<Pairs>(now ? `/pairs?${time}&who=${id}` : null)
  const [{ held, span, deeds, pairs }, busy] = useTogether({ held: stretch, span: chosen, deeds: askedDeeds, pairs: askedPairs }, !now || (askedDeeds.fresh && askedPairs.fresh)), status = useLive<LiveStatus>("/status").data
  const validators = useLive<Validators>(now && !asProgram ? "/validators" : null).data, own = validators?.items.find((x) => x.id === id)
  useEffect(() => { if (v) learn([{ id, label: v.known?.label ?? p?.label ?? own?.name ?? null, kind: v.kind ?? "wallet" }]) }, [id, v, p, own])
  useEffect(() => { if (pairs.data) learn(pairs.data.parties) }, [pairs.data])
  const called = useNames(id, asProgram), name = season?.name ?? v?.known?.label ?? (v?.pool ? `Pool ${v.pool.id}` : called.name), named = name !== short(id)
  const d = deeds.data, wrote = d?.deeds.find((x) => x.key === "wrote")?.count ?? 0, [sent, got] = !d ? [0, 0] : asProgram ? [wrote, d.total - wrote] : [d.total - wrote, wrote]
  const when = !held ? `in the last ${LONG[span]}` : d ? `on ${fmtDay(d.from_ts)}${d.to_ts - d.from_ts < 23 * 3_600_000 ? `, ${fmtTime(d.from_ts)} to ${fmtTime(d.to_ts)} UTC` : ""}` : ""
  const waits = useWaits(id, now ? v : null)

  const did = (count: number, verb: string, other: number, verb2: string) => `${name} ${verb} ${plural(count, "message")}${other ? ` and ${verb2} ${n(other)}` : ""} ${when}.`
  const title = !now ? season!.head : deeds.error && !d ? `${name}` : !d || (!asProgram && !d.total && !validators) ? <Skeleton w="min(100%, 20em)" h={38} />
    : d.total ? (asProgram ? got ? did(got, "got", sent, "sent") : did(sent, "sent", 0, "") : sent ? did(sent, "sent", got, "got") : did(got, "got", 0, ""))
    : own ? works(name, own) : v?.pool ? poolHead(v.pool) : v && v.first_block === null && status?.first_ts ? `${name} has sent and got no message since ${fmtDay(status.first_ts)}.` : `${name} sent and got no message ${when}.`
  const what = season ? <>{season.what} {!now && season.used}</> : !v ? null : v.known ? <>{v.known.what} <A to={v.known.source}>Source</A></>
    : p ? p.status !== "active" ? "A program that has ended. It answers no messages any more." : p.messages ? <>A program. {d && doesWhat(p, d)}</> : p.has_interface ? "A program whose authors published what it can be asked to do." : "A program."
    : own ? <>A <Term word="validator">validator</Term>.</>
    : v.pool ? <>A staking pool.{v.pool.name && <> Its owner calls it “{v.pool.name}”.</>}</>
    : !v.kind || (status && !status.facts.programs) ? "The programs have not been read yet, so this may be a wallet or a program." : wallet(d)

  const facts = <div className="ms-facts">{read.error && !v ? <Unavailable what="Its balance and what waits for it" why={read.error} /> : !v ? <div className="grid gap-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={24} />)}</div> : <Facts rows={[
    ["Balance", <Sum raw={v.balance} />],
    ...(v.pool ? poolRows(v.pool) : []),
    ...(v.share ? shareRows(v.share, status?.head_ts ?? 0) : v.balance !== null && !v.share_read ? [["Staking pool", "Not read"] as [string, ReactNode]] : []),
    own && ["Behind it", <><Rounded value={own.bonded} /> from {plural(own.backers, "backer")} and itself</>],
    own && ["Keeps", own.commission === null ? "Not read" : `${own.commission}% of the rewards`],
    [status?.first_ts ? `Since ${fmtDay(status.first_ts, true)}` : "In all", <>{(v.received > 0 || p) && <span className="block">Got {v.received ? plural(v.received, "message") : "none"}{p && p.senders > 1 && ` from ${plural(p.senders, "sender")}`}</span>}{(v.sent > 0 || !p) && <span className="block">Sent {v.sent ? plural(v.sent, "message") : "none"}</span>}</>],
    p ? ["Created", p.created_block === null ? "Not known" : <A to={`/chain?block=${p.created_block}`}>{upper(dayOf(status, p.created_block))}</A>] : v.first_block !== null && ["First message", <A to={`/chain?block=${v.first_block}`}>{dayOf(status, v.first_block)}</A>],
    v?.last_block != null && ["Last message", <A to={`/chain?block=${v.last_block}`}>{dayOf(status, v.last_block)}</A>],
    ["Waits for it", waits.rows.length ? <Jump className="lk-link" to="waiting">{plural(waits.rows.length, "thing")}</Jump> : waits.state],
    ["Look it up on", <span className="flex flex-wrap gap-x-5 gap-y-1"><A to={asProgram ? `https://explorer.vara.network/vara/programs/${id}` : `https://explorer.vara.network/account/${id}`}>Vara Explorer</A><A to={subscan.account(v.ss58)}>Subscan</A></span>],
  ]} />}</div>
  const ids = v && <><div className="ms-facts"><Facts rows={[["As wallets show it", <Id id={v.ss58} what="the address as wallets show it" />], ["As programs write it", <Id id={v.id} what="the address as programs write it" />]]} /></div>{own && <p className="mt-4 text-[15px]"><A to="/staking">See every validator</A></p>}</>
  const asks = <Got read={deeds} what="What the messages did">{(x) => asProgram ? <Asks d={x} id={id} name={name} /> : <Did d={x} />}</Got>, others = <Got read={pairs} what="Who the messages went between">{(x) => <Others read={x} id={id} asProgram={asProgram} />}</Got>, askedName = asProgram ? "What it is asked for" : "What it did", otherName = asProgram ? "Who uses it" : "With whom"
  // a chart of one column says no more than the facts do
  const quiet = !!d && !d.total && !held, single = !!d && !held && !own && d.bins.filter((b) => b.count).length === 1, half: [string, ReactNode, string?][] = !v ? [] : [
    ...(quiet && !own ? [["Facts", facts], ...(!p ? [["Exact ids", ids] as [string, ReactNode]] : [])] as [string, ReactNode][] : []),
    ...(single ? [["Facts", facts], [askedName, asks], ...((pairs.data?.pairs.length ?? 0) > 1 ? [[otherName, others]] : [])] as [string, ReactNode][] : []),
    ...(d?.reasons.length ? [["Why messages failed", <Reasons d={d} />] as [string, ReactNode]] : []),
    ...(waits.rows.length ? [["What waits for it", <WaitList rows={waits.rows} note={waits.note} now={status?.head_ts ?? Date.parse(new Date().toISOString())} />, "waiting"] as [string, ReactNode, string]] : []),
    ...(v.backing?.length ? [["Validators it backs", <Backing v={v} validators={validators?.items} />] as [string, ReactNode]] : []),
    ...(v.bridge.length ? [["Bridge transfers", <Transfers rows={v.bridge} />, "bridge"] as [string, ReactNode, string]] : []),
    ...(quiet && p ? [["What it is made of", <MadeOf p={p} ss58={v.ss58} status={status} />] as [string, ReactNode]] : []),
  ]

  const canAsk = asProgram && p?.status === "active" && p.has_interface && !!p.code_id
  const top = <>
    <PageMeta title={season ? `${name}, ${asProgram ? "program" : "agent"}` : name} description={season?.meta.description} canonical={season?.meta.canonical ?? `/${asProgram ? "programs" : "address"}/${id}`} image={season?.meta.image} />
    <Crumb items={[["AAN-TV", "/"], own && !season ? ["Staking", "/staking"] : v?.pool ? ["Staking pools", "/staking?of=pools"] : crumb, name]} />
  </>
  if (now && !d && !deeds.error) return <Shell>{top}<Waits /></Shell> // both answers are shown at once, so that nothing moves
  return (
    <Shell>
      {top}
      <PageHead title={typeof title === "string" && !named && title.includes(name) ? <span data-tip={id}>{headline(title)}</span> : title}
        sub={<>{what}<span className="ot-id">{named && <span data-tip={id}>{short(id)}</span>}<Copy text={id} label="Copy address" />{canAsk && <Jump className="lk-link" to="ask">Ask this program</Jump>}{season?.links}</span></>} aside={now && !(quiet && span === "30") ? <SpanChoice value={stretch ? "" as never : chosen} onChange={setSpan} /> : undefined} />
      {season && <div className="mb-4"><Choice label="What the page shows" value={now ? "now" : "season"} options={[["now", "Now"], ["season", "The agents’ season"]]} onChange={(x) => setParams((q) => { q.set("show", x); return q }, { replace: true, preventScrollReset: true })} /></div>}
      {!now ? season!.panels : <div className="lk-grid" aria-busy={busy}>
        {single ? null : quiet ? own && <><Panel title="Its work, every half day" span={8}><Work v={own} read={validators!} /></Panel><Panel title="Facts" span={4}>{facts}</Panel></> : <>
          <Panel title={everyName(d, Number(span))} span={8} aside={held ? <Button size="small" onClick={() => setSpan(span)}>Back to the last {LONG[span]}</Button> : undefined}>
            <Got read={deeds} what="Its messages" rows={8}>{(x) => !x.total ? <Zero>messages in this time</Zero> : <OverTime read={x} h={320} onPick={(a, b) => setParams((q) => { q.set("from", String(a)); q.set("to", String(b)); return q }, { preventScrollReset: true })} />}</Got>
          </Panel>
          <Panel title="Facts" span={4}>{facts}</Panel>
          {(!d || d.total > 0) && <>
            <Panel title={askedName} span={8}>{asks}</Panel>
            <Panel title={otherName} span={4}>{others}</Panel>
          </>}</>}
        {half.map(([head, body, anchor], i) => <Panel key={head} title={head} id={anchor} span={half.length % 2 && i === half.length - 1 ? undefined : 6}>{body}</Panel>)}
        {d && <History id={id} from={d.from_block} to={d.to_block} quiet={quiet} />}
        {v && !quiet && p && <Panel title="What it is made of"><MadeOf p={p} ss58={v.ss58} status={status} /></Panel>}
        {v && !p && (!quiet || own) && <Panel title="Exact ids">{ids}</Panel>}
      </div>}
      {canAsk && <div className="lk-grid"><Ask id={id} code={p!.code_id!} /></div>}
    </Shell>
  )
}

/** A validator's work in one sentence. */
function works(name: string, v: ValidatorEra) {
  const all = v.points.length, chosen = v.points.filter((x) => x !== null).length, idle = v.points.filter((x) => x === 0).length, busy = chosen - idle
  if (v.silent_eras > 0) return `${name} was chosen to add blocks, and has added none for ${eras(v.silent_eras)}.`
  if (!chosen) return `${name} was not chosen to add blocks in the last ${eras(all)}.`
  return `${name} added blocks for ${busy === all ? "all" : `${eras(busy)} out`} of the last ${eras(all)}.`
}
const VAGUE = new Set(["unpublished", "published", "settings", "wrote", "reply"])
/** A wallet nobody has named, from what its own messages did. */
function wallet(d: Deeds | null) {
  const mine = d?.deeds.filter((x) => x.key !== "wrote") ?? [], all = mine.reduce((a, x) => a + x.count, 0), top = mine.filter((x) => !VAGUE.has(x.key)).sort((a, b) => b.count - a.count)[0]
  return !top ? "A wallet." : top.count === all ? `A wallet that ${top.text}.` : top.count * 2 > all ? `A wallet that mostly ${top.text}.` : `A wallet that ${top.text}, among other things.`
}

function Work({ v, read }: { v: ValidatorEra; read: Validators }) {
  const day = (i: number) => fmtDay(read.era_ts - (read.era - read.eras[i]) * 43_200_000)
  const cost = v.silent_eras > 0 && <p className="lk-note mt-3">While it adds no blocks, the {plural(v.backers, "backer")} behind it earn nothing from it.</p>
  if (!v.points.some((x) => x)) return <><Zero>blocks added in the last {n(Math.round(v.points.length / 2))} days</Zero>{cost}</>
  return <><Columns label="Work done every half day" h={300} series={[{ name: "Points for work" }]} cols={v.points.map((x, i) => ({ label: `About ${day(i)}`, tick: i % 14 === 0 ? day(i) : undefined, values: [x ?? 0], more: x === null ? [["Chosen", "no"]] : undefined }))} />{cost}</>
}

/** Which programs one row went to, and what was asked of each. */
const Methods = ({ x }: { x: Deeds["deeds"][number] }) => <div className="grid gap-3"><ul className="lk-rows">{x.methods.map((m, i) => <li key={i}><Link className="min-w-0" to={`/programs/${m.to}`}><Party id={m.to} asProgram /></Link><span className="num">{n(m.count)}</span>{m.method && <span className="col-span-2 text-[14px] text-soft [overflow-wrap:anywhere]">{m.method}</span>}</li>)}</ul><p><A to={`/message/${x.last_id}`}>The latest of them</A></p></div>
function Did({ d }: { d: Deeds }) {
  const most = Math.max(...d.deeds.map((x) => x.count)), bad = d.deeds.some((x) => x.failed + x.not_run)
  return <Table label="What it did" rows={d.deeds} rowKey={(x) => x.key} sort="Messages" top={8} open={(x) => <Methods x={x} />} cols={[
    { head: "What", cell: (x) => (x.key === "wrote" ? "Got a message from a program" : upper(x.text)) },
    { head: "Messages", wide: true, width: "34%", by: (x) => x.count, cell: (x) => <Meter value={x.count} most={most} width={52}>{n(x.count)}</Meter> },
    ...(bad ? [{ head: "Failed", tip: "Messages that stopped with an error or could not run.", wide: true, width: "14%", num: true, by: (x: Deeds["deeds"][number]) => x.failed + x.not_run, cell: (x: Deeds["deeds"][number]) => <Bad bad={x.failed + x.not_run} of={x.count} /> }] : []),
  ]} />
}

/** What senders ask of a program, a row for each thing. Methods that come to the same thing share one. */
function Asks({ d, id, name }: { d: Deeds; id: Hex; name: string }) {
  const bad = d.deeds.reduce((a, x) => a + x.failed + x.not_run, 0), failed = useLive<Rows<LiveMessage>>(bad ? `/messages?recipient=${id}&outcome=failed&from=${d.from_block}&to=${d.to_block}&limit=200` : null).data
  const by = new Map<string, { what: string; methods: (string | null)[]; count: number }>()
  for (const x of d.deeds) for (const m of x.key === "wrote" ? [] : x.methods.filter((one) => one.to === id)) {
    const say = m.method && knownDeed({ entry: "handle", method: m.method }, name)?.[3], what = x.key === "start" ? "To be started" : say ? upper(say) : m.method ? spoken(m.method) : "Something the chain does not explain", one = by.get(what) ?? { what, methods: [], count: 0 }
    one.methods.push(m.method); one.count += m.count; by.set(what, one)
  }
  const rows = [...by.values()], most = Math.max(...rows.map((x) => x.count)), of = (x: (typeof rows)[number]) => failed!.items.filter((m) => x.methods.includes(m.method)).length
  if (!rows.length) return <Zero>messages to it in this time</Zero>
  return <Table label="What it is asked for" rows={rows} rowKey={(x) => x.what} sort="Messages" top={8} cols={[
    { head: "What", cell: (x) => <>{x.what}{x.what !== "To be started" && <small className="block text-[14px] text-soft [overflow-wrap:anywhere]">{x.methods.filter(Boolean).join(", ")}</small>}</> },
    { head: "Messages", wide: true, width: "30%", by: (x) => x.count, cell: (x) => <Meter value={x.count} most={most} width={52}>{n(x.count)}</Meter> },
    ...(failed && failed.next === null ? [{ head: "Failed", tip: "Messages that stopped with an error.", wide: true, width: "16%", num: true, by: of, cell: (x: (typeof rows)[number]) => <Bad bad={of(x)} of={x.count} /> }] : []),
  ]} />
}

function Others({ read, id, asProgram }: { read: Pairs; id: Hex; asProgram: boolean }) {
  useNamesRead()
  const [all, setAll] = useState(false), by = new Map<Hex, { id: Hex; count: number; program: boolean }>(), kind = new Map(read.parties.map((x) => [x.id, x.kind]))
  for (const x of read.pairs) { const other = x.from === id ? x.to : x.from, one = by.get(other) ?? { id: other, count: 0, program: kind.get(other) === "program" }; one.count += x.count; by.set(other, one) }
  const rows = [...by.values()].sort((a, b) => b.count - a.count), shown = all ? rows : rows.slice(0, 7)
  if (!rows.length) return <Zero>{asProgram ? "senders" : "programs"}</Zero>
  return <><ul className={`lk-rows${all ? " lk-fill" : ""}`}>{shown.map((x) => <li key={x.id}>
    <Link className="min-w-0" to={`/${x.program ? "programs" : "address"}/${x.id}`}><Party id={x.id} asProgram={x.program} /></Link><b className="num">{n(x.count)}</b>
    <span className="col-span-2"><Meter value={x.count} most={rows[0].count} /></span>
  </li>)}</ul>{rows.length > shown.length && <p className="lk-all"><Button kind="quiet" onClick={() => setAll(true)}>Show all {n(rows.length)}</Button></p>}</>
}

const Reasons = ({ d }: { d: Deeds }) => <ul className="lk-rows">{faults(d.reasons).slice(0, 8).map((x) => <li key={x.say}><Link to={`/message/${x.last_id}`}>{x.say}</Link><b className="num">{n(x.count)}</b></li>)}</ul>

/** What its own list holds, and what waits on it in the lists of others: a voucher it can spend, a silent validator it backs. */
function useWaits(id: Hex, v: AddressView | null) {
  const status = useLive<LiveStatus>("/status").data, everyone = useLive<WaitingList>(v ? "/waiting" : null)
  const rows = useMemo(() => {
    if (!v) return []
    const silent = new Set(v.backing?.filter((b) => b.silent_eras > 0).map((b) => b.id))
    return [...v.waiting, ...(everyone.data?.items ?? []).filter((w) => w.who !== id && (w.other === id || (w.kind === "validator" && silent.has(w.who!))))]
  }, [id, v, everyone.data])
  const missed = v ? [...new Set([...v.unread, ...v.failed])].map((k) => READING[k][1].replace("mailbox messages", "messages left for wallets")) : [], whole = !!v && wholeReading(status, v.unread) && !v.failed.length && v.backing !== null && !!everyone.data
  const note = whole || !status || (everyone.loading && !everyone.data) ? null : missed.length ? `There may be more: ${inWords(missed)} could not be read.` : "There may be more: not everything could be read just now."
  return { rows, note, state: whole ? "Nothing" : note ? "Nothing found, but not everything could be read" : <Skeleton w={80} h={20} /> }
}
/** A row about this address leads one step further, not back to this page. */
const onward = (w: Waiting) => !w.href.startsWith("/address/") ? w.href : w.kind === "mailbox" ? `/message/${w.facts.message}` : w.kind === "bridge" ? "#bridge" : `/waiting?who=${w.who}&at=${w.key}`
const Way = ({ to, children }: { to: string; children: ReactNode }) => (to[0] === "#" ? <Jump to={to.slice(1)}>{children}</Jump> : <Link to={to}>{children}</Link>)
/** Commas in thousands, and days for the chain's own half days. */
const plain = (s: string) => s.replace(/(\d) (?=\d{3})/g, "$1,").replace(/(\d+) eras in a row/, (_, k: string) => eras(Number(k)))
function WaitList({ rows, note, now }: { rows: Waiting[]; note: string | null; now: number }) {
  const [all, setAll] = useState(false)
  return <><ul className="lk-rows">{(all ? rows : rows.slice(0, 6)).map((w, i) => { const t = whenOf(w, now); return <li key={w.key}>{w.kind === "mailbox" && w.other ? <span><Way to={onward(w)}>A message</Way> from <A to={`/programs/${w.other}`}>{nameOf(w.other, true).name}</A></span> : <Way to={onward(w)}><span data-tip={w.value !== null && /\d\sW?VARA\b/.test(w.title) ? sumTip(w.value, w.kind === "bridge" ? "WVARA" : "VARA") : undefined}>{headline(plain(w.title))}</span></Way>}<small data-tip={t?.tip}>{t?.text}</small>{w.action && w.action !== rows[i - 1]?.action && <span className="col-span-2 text-[14px] text-soft">{plain(w.action)}</span>}</li> })}</ul>
    {rows.length > 6 && !all && <p className="lk-all"><Button kind="quiet" onClick={() => setAll(true)}>Show all {n(rows.length)}</Button></p>}{note && <p className="lk-note mt-3">{note}</p>}</>
}

function Transfers({ rows }: { rows: BridgeTransfer[] }) {
  const [all, setAll] = useState(false)
  return <><ul className="lk-rows">{(all ? rows : rows.slice(0, 6)).map((t) => <li key={t.nonce}><Link to={`/bridge/${t.nonce}`}>{t.token && t.amount !== null && t.decimals !== null && <><Logo of={t.token} slot /> </>}<span data-tip={t.amount !== null && t.decimals !== null ? sumTip(t.amount, t.token ?? "tokens", t.decimals) : undefined}>{carries(t)}</span> to Ethereum</Link><small><Stands state={t.state} />, <Ago ts={t.ts} /></small></li>)}</ul>
    {rows.length > 6 && !all && <p className="lk-all"><Button kind="quiet" onClick={() => setAll(true)}>Show all {n(rows.length)}</Button></p>}</>
}

const Backing = ({ v, validators }: { v: AddressView; validators?: ValidatorEra[] }) => <><ul className="lk-rows">{v.backing!.map((b) => {
  const one = validators?.find((x) => x.id === b.id)
  return <li key={b.id}><Link className="min-w-0" to={`/address/${b.id}`}>{b.name ?? <Party id={b.id} />}</Link><small>{b.silent_eras ? `No work for ${eras(b.silent_eras)}` : one?.points.at(-1) === null ? "Not chosen now" : "At work"}</small>{one && <span className="col-span-2 text-[14px] text-soft">{plural(one.backers, "backer")}, {one.commission === null ? "what it keeps of the rewards was not read" : `keeps ${one.commission}% of the rewards`}</span>}</li>
})}</ul><p className="lk-all text-[15px]"><A to={`/staking?who=${v.id}`}>See what {v.backing!.length === 1 ? "it earns" : "they earn"}</A></p></>

function MadeOf({ p, ss58, status }: { p: LiveProgram; ss58: string; status: LiveStatus | null }) {
  const [open, setOpen] = useState(false)
  return <><Facts rows={[
    ["State", <Word tip={STATES[STORAGE_STATE[p.status].word]}>{STATUS[p.status]}</Word>],
    !!p.inheritor && ["Its funds went to", <Link className="inline-flex max-w-full" to={`/address/${p.inheritor}`}><Party id={p.inheritor} /></Link>],
    ["Created in block", p.created_block === null ? "Not known" : <A to={`/chain?block=${p.created_block}`}>{fmtBlock(p.created_block)}</A>],
    ["Its name comes from", !p.label ? "It gives itself none" : p.label_source === "known" ? "What it is publicly called" : p.label_source === "interface" ? "The interface it publishes" : "The services in its interface"],
    onlyMade(p) ? null : ["Asked for so far", p.methods.length ? <span className="[overflow-wrap:anywhere]">{p.methods.join(", ")}</span> : p.messages ? "Nothing with a published name" : status?.first_ts ? <>Nothing since <Moment ts={status.first_ts}>{fmtDay(status.first_ts, true)}</Moment></> : "Nothing"],
    ["Address", <Id id={p.id} what="the address" />], ["As wallets show it", <Id id={ss58} what="the address as wallets show it" />],
    ["Code", p.code_id ? <Id id={p.code_id} what="the code id" /> : "Not known"],
    !(p.has_interface && p.code_id) && ["Interface", "Not published on the chain"],
  ]} />{p.has_interface && p.code_id && <details className="lk-fold mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}><summary>Its interface, in full</summary><div>{open && <InterfaceText code={p.code_id} />}</div></details>}</>
}

/** Its messages and the rest of what the chain recorded of it, newest first. Each list is held down to its own oldest row, so nothing is missing between two rows. */
function History({ id, from, to, quiet }: { id: Hex; from: number; to: number; quiet: boolean }) {
  const m = usePages<LiveMessage>(`/messages?address=${id}&from=${from}&to=${to}&limit=30`), a = usePages<Activity>(`/activity?who=${id}&from=${from}&to=${to}&limit=20`)
  const floor = Math.max(m.next !== null ? m.items.at(-1)?.block ?? 0 : 0, a.next !== null ? a.items.at(-1)?.block ?? 0 : 0), items = [...m.items, ...a.items.map((x) => (x.href === `/address/${id}` ? { ...x, href: null } : x))].filter((x) => x.block > floor).sort((x, y) => y.block - x.block || y.rev - x.rev)
  const reading = (m.loading && !m.data) || (a.loading && !a.data), wrong = m.error ?? a.error ?? m.moreError ?? a.moreError
  if (quiet && !items.length && !wrong) return null
  return (
    <Panel title={quiet ? "What it did" : "Its messages, newest first"} aside={!quiet && <A to={`/board?address=${id}`}>Filter them</A>}>
      {wrong && <Unavailable what={m.error || m.moreError ? "Some of its messages" : "What it did besides messages"} why={wrong} />}
      {reading ? <div className="grid gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={44} />)}</div> : items.length > 0 && <Messages items={items} me={id} more={floor > 0} label="Its messages, newest first" />}
      {floor > 0 && <p className="lk-all"><Button aria-disabled={m.busy || a.busy} onClick={() => { if (m.next !== null) void m.more(); if (a.next !== null) void a.more() }}>{m.busy || a.busy ? "Reading" : "Show older"}</Button></p>}
    </Panel>
  )
}
