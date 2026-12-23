import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Logo } from "@/components/Logo"
import { Coin, headline } from "@/components/vara"
import { Ago, Change, Sum } from "@/components/live"
import { Link } from "react-router"
import { Party, learn, nameOf, useNames, useNamesRead } from "@/components/between"
import { Pattern } from "@/components/Pattern"
import { Term } from "@/components/Term"
import { Stands, carries } from "@/components/waiting/parts"
import { endless, keeping, passes, span, wants, whenOf } from "@/components/waiting/words"
import { A, Choice, Columns, Figure, Fill, Meter, Panel, Skeleton, Spark, Table, Unavailable, Word, Zero, type Column } from "@/look"
import { about, fmtMoment, S, W, dollars, fmtDay, momentTip, n, plural, programs, short, sumTip, varaNumber, weekName } from "@/lib/data"
import { useLive, useStream, type BridgePage, type Days, type Deeds, type Hex, type LiveMessage, type Rows, type Validators, type WaitingList } from "@/lib/live"
import { eras } from "@/lib/plain"
import { deed } from "../programs/sentence"
import type { inUse } from "../programs/used"
import { pct } from "../treasury/say"
import { faults } from "./say"

type Read<T> = ReturnType<typeof useLive<T>>
const failed = "These messages stopped with an error or could not run."
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** A panel's content while it is read, or the word that it could not be. */
export function Got<T>({ read, what, rows = 5, tall, children }: { read: Read<T>; what: string; rows?: number; /** a chart: the height of what is coming, as classes, so that nothing below it moves */ tall?: string; children: (data: T) => ReactNode }) {
  if (read.data) return children(read.data)
  if (read.error) return <Unavailable what={what} why={read.error} />
  return <div className="grid gap-3" role="status" aria-label={`Reading ${what.toLowerCase()}`}>{tall ? <Skeleton h={0} className={tall} /> : Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={26} />)}</div>
}
/** When a reading is from, if the last try to make it again failed. */
export const Old = ({ of: { ok, read_at } }: { of: { ok: boolean; read_at: number } }) => (ok ? null : <p className="lk-note mt-4">The last try to read this again failed. These figures are from {fmtMoment(read_at)}.</p>)
const all = (to: string, text: string) => <Link to={to}>{text}</Link>

/** Who did it and through what, under one row of what was done. */
function Detail({ d }: { d: Deeds["deeds"][number] }) {
  const by = useMemo(() => { const m = new Map<Hex, { to: Hex; count: number }>(); for (const x of d.methods) { const one = m.get(x.to) ?? { to: x.to, count: 0 }; one.count += x.count; m.set(x.to, one) } return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 5) }, [d]), bad = d.failed + d.not_run
  return (
    <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
      <div><p className="text-soft">By</p><ul className="mt-1 grid gap-1.5">{d.from.slice(0, 5).map((x) => <li key={x.id} className="flex items-center justify-between gap-4"><Link to={`/address/${x.id}`} className="min-w-0"><Party id={x.id} /></Link><span className="num shrink-0">{n(x.count)}</span></li>)}</ul>{d.senders > 5 && <p className="mt-1.5 text-soft">and {n(d.senders - Math.min(5, d.from.length))} more</p>}</div>
      <div><p className="text-soft">Through</p><ul className="mt-1 grid gap-1.5">{by.map((x) => <li key={x.to} className="flex items-center justify-between gap-4"><Link to={`/programs/${x.to}`} className="min-w-0"><Party id={x.to} asProgram /></Link><span className="num shrink-0">{n(x.count)}</span></li>)}</ul>{d.programs > by.length && <p className="mt-1.5 text-soft">and {n(d.programs - by.length)} more</p>}</div>
      <p className="sm:col-span-2">{bad > 0 && <><Word tone="failed" tip={failed}>{n(bad)} failed.</Word> </>}<A to={`/message/${d.last_id}`}>The latest of them</A></p>
    </div>
  )
}
/** What the messages did, by how many addresses had a part in it and by how many messages it took. */
export function Did({ read }: { read: Read<Deeds> }) {
  return (
    <Panel title="What they did" span={8} id="did">
      <Got read={read} what="What the messages did" rows={8}>{(d) => {
        const who = Math.max(...d.deeds.map((x) => x.senders)), most = Math.max(...d.deeds.map((x) => x.count))
        return !d.deeds.length ? <Zero>messages</Zero> : <Table label="What they did" rows={d.deeds} rowKey={(x) => x.key} sort="Addresses" top={10} open={(x) => <Detail d={x} />} cols={[
          { head: "What", cell: (x) => cap(x.text) },
          { head: "Senders", tip: "Different addresses that sent these messages.", width: "23%", by: (x) => x.senders * 1e6 + x.count, cell: (x) => <Meter value={x.senders} most={who} width={34}>{n(x.senders)}</Meter> },
          { head: "Messages", width: "23%", by: (x) => x.count, cell: (x) => <Meter value={x.count} most={most} color="var(--pale)" width={46}>{n(x.count)}</Meter> },
        ]} />
      }}</Got>
    </Panel>
  )
}

/** The middle one, which a day of an airdrop does not move. */
const middle = (values: number[]) => { const m = values.sort((a, b) => a - b), k = m.length >> 1; return !k ? m[0] ?? null : m.length % 2 ? m[k]! : (m[k - 1]! + m[k]!) / 2 }
const DAILY = {
  accounts: { name: "Wallets", of: (d: Days["items"][number]) => d.accounts, say: (v: number) => `${n(v)} wallets use Vara` },
  moved: { name: "VARA moved", of: (d: Days["items"][number]) => (d.moved == null ? null : varaNumber(d.moved)), say: (v: number) => `${about(v)} VARA move` },
  transactions: { name: "Transactions", of: (d: Days["items"][number]) => d.transactions, say: (v: number) => `wallets send ${n(v)} transactions` },
  fees: { name: "Fees paid", of: (d: Days["items"][number]) => (d.fees === null ? null : varaNumber(d.fees)), say: (v: number) => `wallets pay ${n(v)} VARA in fees` },
}
/** Every wallet that sent a transaction, which is many more than those that write to programs. Counted by Vara Explorer. */
export function Everybody() {
  const [what, setWhat] = useState<keyof typeof DAILY>("accounts"), daily = DAILY[what]
  const read = useLive<Days>("/days"), past = read.data?.items.filter((d, i, all) => d.whole || i < all.length - 1) ?? [], last = past.slice(-30), figure = (v: number | null) => (v === null ? "Not read" : n(v))
  // a sum with a day missing would pass for a smaller sum
  const full = last.every((d) => d.whole && d.transactions !== null && d.fees !== null), sent = full ? last.reduce((a, d) => a + d.transactions!, 0) : null, each = sent ? last.reduce((a, d) => a + varaNumber(d.fees), 0) / sent : 0
  const usual = (days: Days["items"], of = daily.of) => middle(days.flatMap((d) => (d.whole ? of(d) ?? [] : []))), normal = usual(last), wrote = last.every((d) => d.to_programs !== null) ? middle(last.map((d) => d.to_programs!)) : null
  const money = what === "moved" || what === "fees", title = normal === null ? "Wallets that use Vara each day" : `On a normal day, ${daily.say(normal)}${what !== "accounts" || wrote === null ? "" : `, ${n(wrote)} of them with a program`}`
  return (
    <Panel id="everybody" title={money && normal !== null ? <span data-tip={sumTip(normal)}>{headline(title)}</span> : title} about={<>{normal !== null && "A normal day is the middle value when the last 30 daily counts are sorted. "}{what === "moved" ? "Every transfer counts, also one between two accounts of the same owner." : "Every wallet that sent a transaction counts, including those that only moved VARA, staked or voted."}</>} aside={read.data && <A to={read.data.source}>Counted by <Coin named /> Vara Explorer</A>}>
      <Got read={read} what="How many wallets use Vara each day" tall="min-h-[390px] max-md:min-h-[520px]">{(r) => <>
        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2"><Choice label="What to count" value={what} options={Object.entries(DAILY).map(([k, d]) => [k, d.name.split(" ")[0]!] as [keyof typeof DAILY, string])} onChange={setWhat} /></div>
        <Columns key={what} label={`${daily.name}, by day`} each="a day" h={220} series={[{ name: daily.name }]} cols={r.items.map((d, i): Column => {
          const ts = Date.parse(d.date)
          return { label: fmtDay(ts, true), tick: !i || d.date.endsWith("-01") ? fmtDay(ts) : undefined, values: daily.of(d) === null ? null : [daily.of(d)!], partial: d.whole ? undefined : i === r.items.length - 1 ? "so far" : "not counted in full",
            more: [["Wrote to a program", figure(d.to_programs)], ...Object.entries(DAILY).filter(([k]) => k !== what).map(([, x]) => [x.name, x.of(d) === null ? "Not read" : n(Math.round(x.of(d)!))] as [string, string])] }
        })} />
        <div className="lk-figures mt-6">
          {Object.values(DAILY).map(({ name, of }) => { const now = usual(last, of), then = usual(past.slice(-60, -30), of), say = (v: number) => `${v >= 1e6 ? about(v) : n(Math.round(v))}${/VARA|Fees/.test(name) ? " VARA" : ""}`; return now !== null && <Figure key={name} name={`${name} a day`} note={then !== null && <Change from={then} to={now} was="in the 30 days before" say={say} />}>{say(now)}</Figure> })}
          {each > 0 && <Figure name="Average fee" note={dollars(each) && `about ${dollars(each)}`} about={<>AAN-TV divides total fees by the number of transactions in those 30 days.<br />{sumTip(each)}</>}>{`${each.toFixed(2)} VARA`}</Figure>}
        </div>
        <Old of={r} />
      </>}</Got>
    </Panel>
  )
}

const SHOWN = 20, ASKED = 100
/** The newest messages, those that say the same thing gathered into one line: the latest of them, and how many. */
function useLatest() {
  const first = useLive<Rows<LiveMessage>>(`/messages?limit=${ASKED}`), [more, setMore] = useState<LiveMessage[]>([]), known = first.data?.items, names = useNamesRead()
  useStream({ message: (m: LiveMessage) => setMore((old) => [m, ...old.filter((x) => x.id !== m.id)].slice(0, ASKED)) }, first.data?.rev ?? null)
  const items = useMemo(() => {
    const by = new Map((known ?? []).map((m) => [m.id, m])), same = new Map<string, { m: LiveMessage; count: number }>()
    for (const m of more) by.set(m.id, m)
    for (const m of [...by.values()].filter((x) => x.entry !== "event").sort((a, b) => b.block - a.block)) {
      const key = `${m.from} ${deed(m, nameOf(m.to, true).name)}`, one = same.get(key)
      if (one) one.count++; else same.set(key, { m, count: 1 })
    }
    return [...same.values()].slice(0, SHOWN)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a name learned later changes what a message says
  }, [known, more, names])
  return { ...first, items, fresh: new Set(more.map((m) => m.id)) }
}
function Row({ m, count, isNew }: { m: LiveMessage; count: number; isNew: boolean }) {
  const from = useNames(m.from, m.entry === "sent"), to = useNames(m.to, true), bad = m.outcome === "failed" || m.outcome === "not_run"
  return <li data-new={isNew || undefined}><Link to={`/message/${m.id}`}><b data-tip={from.named ? undefined : m.from}>{!from.named && <><Pattern id={m.from} /> </>}{from.name}</b> <span className={bad ? "text-critical" : undefined}>{deed(m, to.name)}</span>{count > 1 && <span className="text-soft"> {n(count)} times</span>}</Link><time dateTime={new Date(m.ts).toISOString()}><Ago ts={m.ts} /></time></li>
}
/** The newest messages, added as they reach the chain. */
export function Latest() {
  const { items, data, error, fresh } = useLatest()
  return (
    <Panel title="Happening now" span={4} aside={all("/board", "All activity")}>
      {data ? items.length ? <Fill>{items.map(({ m, count }) => <Row key={m.id} m={m} count={count} isNew={fresh.has(m.id)} />)}</Fill> : <Zero>messages so far</Zero> : error ? <Unavailable what="The newest messages" why={error} /> : <Skeleton h={320} />}
    </Panel>
  )
}

/** How many failed and what share that is, in ink: every busy program has some, and no number marks where it becomes too many. */
export const Bad = ({ bad, of }: { bad: number; of: number }) => (bad ? <span className="whitespace-nowrap">{n(bad)}<span className="text-soft">, {pct(bad / of * 100)}</span></span> : <span className="text-soft">none</span>)
export const OWN_SCALE = "Each row has its own scale."

/** The programs the messages went to. */
export function Programs({ read, long }: { read: Read<NonNullable<ReturnType<typeof inUse>>>; long: string }) {
  return (
    <Panel title="Programs they used" about={OWN_SCALE} span={8} aside={all("/programs", "All programs")}>
      <Got read={read} what="Which programs were used" rows={8}>{(rows) => !rows.length ? <Zero>programs used</Zero> : <Table label="Programs they used" rows={rows} rowKey={(x) => x.id} sort="Messages" top={8} cols={[
        { head: "Program", cell: (x) => <Link to={`/programs/${x.id}`}><Party id={x.id} asProgram /></Link> },
        { head: `Last ${long}`, tip: "Messages over time. Each program has its own scale.", width: "16%", cell: (x) => <Spark label={`Messages in the last ${long}`} values={x.bins} /> },
        { head: "Messages", num: true, by: (x) => x.count, cell: (x) => n(x.count) },
        { head: "Senders", tip: "Different addresses that sent these messages.", num: true, by: (x) => x.from, cell: (x) => n(x.from) },
        { head: "Failed", tip: failed, num: true, by: (x) => x.failed, cell: (x) => <Bad bad={x.failed} of={x.count} /> },
      ]} />}</Got>
    </Panel>
  )
}

/** Why messages failed, in plain words, the most common first. What does not fit is counted together, so that the numbers add up. */
export function Failed({ read, days }: { read: Read<Deeds>; days: string }) {
  return (
    <Panel title="Why messages failed" span={4} id="failed" aside={all(`/board?days=${days}&outcome=failed`, "All that failed")}>
      <Got read={read} what="Why messages failed">{(d) => { const list = faults(d.reasons), shown = list.length > 9 ? list.slice(0, 8) : list, rest = list.slice(shown.length).reduce((a, x) => a + x.count, 0), most = Math.max(rest, list[0]?.count ?? 0); return !list.length ? <Zero>messages failed</Zero> : <ul className="grid gap-3 pointer-coarse:gap-[21px] text-[15px]">{shown.map((x) => <li key={x.say} className="relative"><Link to={`/message/${x.last_id}`} className="underline-offset-4 after:absolute after:z-1 after:-inset-y-1.5 pointer-coarse:after:-inset-y-[10.5px] after:inset-x-0 hover:underline">{x.say}</Link><Meter value={x.count} most={most}>{n(x.count)}</Meter></li>)}{rest > 0 && <li>Other reasons<Meter value={rest} most={most}>{n(rest)}</Meter></li>}</ul> }}</Got>
    </Panel>
  )
}

export function Votes({ read, now }: { read: Read<WaitingList>; now: number }) {
  return (
    <Panel title={<><Term word="referendum">Votes</Term> open now</>} span={6} aside={all("/treasury", "All votes")}>
      <Got read={read} what="Which votes are open" rows={4}>{(w) => {
        const votes = w.items.filter((x) => x.kind === "referendum").sort((a, b) => (a.until_ts ?? Infinity) - (b.until_ts ?? Infinity))
        return w.unread.includes("referendum") ? <Unavailable what="Which votes are open" /> : !votes.length ? <Zero>votes open</Zero> : <Table label="Votes open now" rows={votes} rowKey={(v) => v.key} cols={[
          { head: "What it would do", cell: (v) => { const sum = v.value ? dollars(varaNumber(v.value)) : null; return <><Link to={v.href} data-tip={v.value === null ? undefined : sumTip(v.value)}>{headline(wants(v))}</Link>{sum && <small className="block text-[14px] text-soft" data-tip={sumTip(v.value!)}>about {sum}</small>}</> } },
          { head: "So far", tip: "What would happen if the votes stayed as they are.", width: "24%", cell: (v) => { const p = passes(v); return p === null ? <Word>Not decided yet</Word> : p ? <b data-tip="The votes so far are enough for the proposal to pass.">Would pass</b> : <span data-tip="The votes so far fall short of what the proposal needs." className="max-md:whitespace-nowrap">Would not pass</span> } },
          { head: "Closes", tip: "When the vote or its current stage is expected to end.", num: true, by: (v) => v.until_ts ?? Infinity, width: "20%", cell: (v) => (v.until_ts === null ? "no date yet" : <span data-tip={`Estimate\n${momentTip(v.until_ts)}`}>{passes(v) === null && v.until_block !== null ? whenOf(v, now)!.text : v.until_ts > now ? `in ${span(v.until_ts - now)}` : "now"}</span>) },
        ]} />
      }}</Got>
    </Panel>
  )
}

export function Waits({ read, now }: { read: Read<WaitingList>; now: number }) {
  return (
    <Panel title="Waiting for someone" span={6} aside={all("/waiting", "All that waits")}>
      <Got read={read} what="What is waiting" rows={6}>{(w) => {
        const next = w.items.filter((x) => x.kind !== "referendum" && x.until_ts && x.until_ts > now).sort((a, b) => a.until_ts! - b.until_ts!), left = endless(w.items).filter((x) => x.key !== "referendum")
        if (!next.length && !left.length) return <Zero>things waiting</Zero>
        return <ul className="lk-rows">
          {next.slice(0, 2).map((x) => <li key={x.key}><Link to={x.href} data-tip={x.value !== null && /\bVARA\b/.test(x.title) ? sumTip(x.value) : undefined}>{headline(x.title)}</Link><time data-tip={`Estimate\n${momentTip(x.until_ts!)}`}>ends in {span(x.until_ts! - now)}</time></li>)}
          {left.slice(0, 9 - Math.min(2, next.length)).map((x) => <li key={x.key}><Link to={`/waiting?kind=${/^(ready|stuck|proof)$/.test(x.key) ? "bridge" : x.key}`}><b className="num">{n(x.count)}</b> {x.say}</Link></li>)}
        </ul>
      }}</Got>
    </Panel>
  )
}

/** Who adds the blocks, how much VARA stands behind them, and who has stopped working. */
export function Keepers({ read }: { read: Read<Validators> }) {
  useEffect(() => { if (read.data) learn(read.data.items.filter((i) => i.name).map((i) => ({ id: i.id, label: i.name, kind: "wallet" as const }))) }, [read.data])
  return (
    <Panel title={<><Term word="validator">Validators</Term></>} span={4} aside={all("/staking", "Find yours")}>
      <Got read={read.data && !read.data.items.length ? { ...read, data: null, error: "They have not been read yet." } : read} what="The validators" rows={4}>{(v) => {
        const { idle, work } = keeping(v.items), raw = v.items.reduce((a, x) => a + BigInt(x.bonded), 0n), sum = Number(raw) / 1e12, worth = dollars(sum)
        return <>
          <div className="lk-figures" data-small><Figure name={<span data-tip="These validators earned points in the latest era.">Working</span>} to="/staking#validators">{n(work)}<i>of {n(v.items.length)}</i></Figure><Figure name="VARA staked" to="/staking#validators" note={worth && <span data-tip={sumTip(raw)}>about {worth}</span>}><Sum value={raw}>{(sum / 1e9).toFixed(2)} billion</Sum></Figure></div>
          <ul className="lk-rows mt-4">{idle.slice(0, 3).map((x) => <li key={x.id}><Link to={`/address/${x.id}`}><b>{x.name ?? short(x.id)}</b> <span className="text-soft">earns its {plural(x.backers, "backer")} nothing</span></Link><small>no work for {eras(x.silent_eras)}</small></li>)}</ul>
        </>
      }}</Got>
    </Panel>
  )
}

export function Crossed() {
  const read = useLive<BridgePage>("/bridge?limit=6", 60_000)
  return (
    <Panel title={<><Term word="bridge">Bridge</Term> to <Logo of="Ethereum" /> Ethereum</>} span={4} aside={all("/bridge", "All transfers")}>
      <Got read={read} what="What crossed the bridge">{(b) => !b.items.length ? <Zero>transfers</Zero> : <ul className="lk-rows">{b.items.map((t) => <li key={t.nonce}><Link to={`/bridge/${t.nonce}`}><b data-tip={t.amount !== null && t.decimals !== null ? sumTip(t.amount, t.token ?? "tokens", t.decimals) : undefined}>{t.token && t.amount !== null && t.decimals !== null && <><Logo of={t.token} slot /> </>}{carries(t)}</b> <Stands state={t.state} /></Link><time dateTime={new Date(t.ts).toISOString()}><Ago ts={t.ts} /></time></li>)}</ul>}</Got>
    </Panel>
  )
}

/** The agent season, a part of Vara, as the last edition counted it. */
export function Season() {
  const weeks = useMemo(() => Array.from({ length: Math.ceil(S.length / 7) }, (_, i) => S.slice(i * 7, i * 7 + 7)).map((w): Column => ({ ...weekName(w), tick: fmtDay(w[0].date), values: [w.reduce((a, d) => a + d.interactions, 0)], partial: w.length < 7 || w.some((d) => d.partial) ? "not a whole week" : undefined })), [])
  return (
    <Panel title={<>Agent <Term word="season">season</Term></>} span={4} aside={all("/agents", "All agents")}>
      <div className="lk-figures" data-small><Figure name="Programs" to="/agents?of=programs#list">{n(programs.length)}</Figure><Figure name="Messages in 14 days" to="/interactions?kind=interaction&period=current#search">{n(W.current.interactions)}</Figure></div>
      <div className="mt-4"><Columns label="Messages of the season per week" h={130} cols={weeks} series={[{ name: "Messages" }]} /></div>
    </Panel>
  )
}
