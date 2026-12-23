import { useEffect, useMemo } from "react"
import { Ago, Moment } from "@/components/live"
import { Link, Navigate, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Party, age, fmtBlock, learn, nameOf, useNamesRead } from "@/components/between"
import { binName, everyName } from "@/components/over-time"
import { LONG, SpanChoice, useSpan } from "@/components/span"
import { ADDRESS } from "@/components/waiting/words"
import { A, Button, Choice, Columns, Facts, Fill, Fold, PageHead, Panel, Skeleton, Spark, Unavailable, Zero, type Column } from "@/look"
import { explorerUrl } from "@/lib/api"
import { D, STORAGE_STATE, fmtDay, fmtMoment, momentTip, n, plural, programPath, programs, short } from "@/lib/data"
import { STATES } from "@/lib/plain"
import { readOf, useLive, useTogether, type Activity, type Deeds, type LiveProgram, type LiveStatus, type Page, type Pairs, type Rows } from "@/lib/live"
import { Bad, Got, OWN_SCALE } from "../network/panels"
import { Followed } from "./Followed"
import { ago, doesWhat, firstSentence, onlyMade, programsHead, type Reach } from "./heads"
import { Find, Listed, SortBy, useOrder, type Col } from "./Listed"
import { usePages } from "./pages"
import { InterfaceText } from "./shared"
import { USED, inUse, uses } from "./used"

const STATE: Record<LiveProgram["status"], string> = { active: "can be used", exited: "finished by itself", terminated: "stopped for good" }
const SHOWN = [["used", "In use"], ["all", "All"], ["listed", "Listed on AAN-TV"]] as const

const naming = (p: LiveProgram) => { const known = nameOf(p.id, true); return known.named ? known.name : p.label ?? short(p.id) }
const pathOf = (id: string) => programPath(id) ?? `/programs/${id}`

/** What a program does, in the best words there are: those it is publicly known by, its authors' own, or what its senders did. */
function Does({ p, deeds, made, since }: { p: LiveProgram; deeds: Deeds | null; made: number | null; since: number | null }) {
  return <>{p.what ?? firstSentence(D.programs[p.id]?.description) ?? doesWhat(p, deeds, { made, since }).replace(/^Created (?!and )/, "Created (estimate) ")}{p.status !== "active" && ` It ${STATE[p.status]}.`}</>
}

/** Programs that were started, over time. */
function Started({ d }: { d: Deeds }) {
  const cols = d.bins.map((b, i): Column => ({ label: binName(d, b.ts), values: b.count === null ? null : [b.by.start ?? 0], partial: i === d.bins.length - 1 ? "so far" : undefined, tick: d.bin_ms === 3_600_000 ? new Date(b.ts).toISOString().slice(11, 16) : new Date(b.ts).getUTCHours() ? undefined : fmtDay(b.ts) }))
  return cols.some((c) => c.values?.[0]) ? <Columns label="Programs started" h={300} cols={cols} series={[{ name: "Programs started" }]} /> : <Zero>programs started</Zero>
}

export function ProgramsPage() {
  const [params, setParams] = useSearchParams(), [picked, setSpan] = useSpan()
  const find = params.get("find") ?? "", q = find.trim().toLowerCase(), show = SHOWN.find(([k]) => k === (params.get("show") ?? "").replace("followed", "listed"))?.[0] ?? "used"
  const put = (k: string, v: string) => setParams((prev) => { if (v) prev.set(k, v); else prev.delete(k); return prev }, { replace: true, preventScrollReset: true })
  const reading = useLive<LiveStatus>("/status", 60_000), status = reading.data, active = useLive<Page<LiveProgram>>(USED), whole = useLive<Page<LiveProgram>>("/programs?limit=1")
  const every = usePages<LiveProgram>(show === "all" || q ? `/programs?limit=50${q && `&q=${encodeURIComponent(q)}`}` : null)
  const askedPairs = useLive<Pairs>(`/pairs?days=${picked}`, 60_000), askedDeeds = useLive<Deeds>(`/deeds?days=${picked}`, 60_000)
  const [{ span, pairs, deeds }, busy] = useTogether({ span: picked, pairs: askedPairs, deeds: askedDeeds }, askedPairs.fresh && askedDeeds.fresh), when = `in the last ${LONG[span]}`
  const fresh = useLive<Rows<Activity>>("/activity?kind=program_created&limit=20")
  const names = useNamesRead()
  useEffect(() => learn([...(active.data?.items ?? []), ...every.items].map((p) => ({ id: p.id, label: p.label, kind: "program" as const }))), [active.data, every.data, every.items.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const use = useMemo(() => (pairs.data ? uses(pairs.data) : null), [pairs.data])
  const used = useMemo(() => (inUse(use, active.data?.items) ?? []).map((x) => x.program), [active.data, use])
  // ponytail: a program carries the block of its last message, not the time; the mean block time turns one into the other
  const at = (block: number | null) => (block !== null && status?.head && status.head_ts && status.block_ms ? status.head_ts - (status.head - block) * status.block_ms : null)
  const estimate = (ts: number | null) => ts === null ? undefined : `Estimated ${momentTip(ts)}`
  const cols: Col<LiveProgram>[] = [
    { k: "name", head: "Program", by: naming, cell: (p) => <><Link to={pathOf(p.id)}>{naming(p)}</Link><small className="block text-[14px] leading-snug text-soft"><Does p={p} deeds={deeds.data} made={at(p.created_block)} since={status?.first_ts && (p.created_block === null || p.created_block < status.first!) ? status.first_ts : null} /></small></> },
    { k: "time", head: `Last ${LONG[span]}`, tip: "Each bar counts messages to this program over part of the time shown.", width: "17%", wide: true, className: "md:max-xl:hidden", cell: (p) => (use?.has(p.id) ? <Spark label={`Messages ${when}`} values={use.get(p.id)!.bins} /> : null) },
    { k: "messages", head: "Messages", tip: `Messages to the program ${when}.`, num: true, by: (p) => use?.get(p.id)?.count ?? 0, cell: (p) => n(use?.get(p.id)?.count ?? 0) },
    { k: "senders", head: "Senders", tip: `Different addresses that wrote to the program ${when}.`, num: true, by: (p) => use?.get(p.id)?.from ?? 0, cell: (p) => n(use?.get(p.id)?.from ?? 0) },
    { k: "failed", head: "Failed", tip: "Messages that stopped with an error or could not run.", num: true, by: (p) => use?.get(p.id)?.failed ?? 0, cell: (p) => <Bad bad={use?.get(p.id)?.failed ?? 0} of={use?.get(p.id)?.count ?? 0} /> },
    { k: "last", head: "Last used", num: true, date: true, by: (p) => p.last_block, cell: (p) => { const t = at(p.last_block); return <span className="text-soft" data-tip={estimate(t)}>{p.last_block === null ? "none" : t === null ? <A to={`/chain?block=${p.last_block}`}>block {fmtBlock(p.last_block)}</A> : `about ${age(t)}`}</span> } },
  ]
  const order = useOrder(cols, "messages", "order")
  // the register of the agent season stood here once; links to it go on working
  if (["filter", "sort", "q"].some((k) => params.has(k))) { const next = new URLSearchParams(params); next.set("of", "programs"); return <Navigate replace to={`/agents?${next}#list`} /> }

  const failed = active.error ?? whole.error ?? reading.error ?? pairs.error
  const reach: Reach = (status && !status.facts.programs) || (pairs.data && readOf(pairs.data) === "none") ? { state: "unread" } : failed && !(active.data && whole.data && use) ? { state: "failed" } : active.data && whole.data && use ? { state: "read", total: whole.data.total ?? 0, used: used.length, when } : { state: "loading" }
  const listing = show === "all" || !!q, held = [...new Map(every.items.map((p) => [p.id, p])).values()], done = every.next === null
  const registered = q ? programs.filter((p) => p.handle.toLowerCase().includes(q) && !held.some((r) => r.id === p.id)) : []
  const more = (p: LiveProgram) => <div className="grid gap-4"><Facts rows={[
    ["State", <span data-tip={STATES[STORAGE_STATE[p.status].word]}>{STATE[p.status].replace(/^./, (c) => c.toUpperCase())}</span>],
    ["What it was asked for", p.methods.length ? p.methods.join(", ") : p.messages ? "Its messages name no method" : status?.first_ts == null ? "Nothing recorded" : <>Nothing since <Moment ts={status.first_ts}>{fmtDay(status.first_ts)}</Moment></>],
    [status?.first_ts == null ? "Recorded" : `Since ${fmtDay(status.first_ts)}`, <>{plural(p.messages, "message")} from {plural(p.senders, "address").replace(/addresss$/, "addresses")}{p.last_block === null ? "" : <>, the last in <A data-tip={estimate(at(p.last_block))} to={`/chain?block=${p.last_block}`}>block {fmtBlock(p.last_block)}</A></>}</>],
    ["Created", p.created_block === null ? "Not known" : <span data-tip={estimate(at(p.created_block))}>In <A to={`/chain?block=${p.created_block}`}>block {fmtBlock(p.created_block)}</A>{at(p.created_block) ? `, estimate: ${ago(at(p.created_block)!)}` : ""}</span>],
    ["Address", <A className="[overflow-wrap:anywhere]" to={pathOf(p.id)}>{p.id}</A>],
  ]} />{p.has_interface ? <Fold summary="What it can be asked, as its authors published it"><InterfaceText code={p.code_id!} /></Fold> : <p className="text-soft">What it can be asked is not published on the chain.</p>}</div>
  const facts = status?.facts.programs

  return (
    <Shell>
      <PageMeta title="Programs" description="Every program on Vara, what each does and how much it is used." canonical="/programs" image={show === "listed" ? location.origin + explorerUrl("/cards/board.png") : undefined} />
      <PageHead title={programsHead(reach) ?? <Skeleton w="min(100%, 24em)" h={75} />} aside={<SpanChoice value={picked} onChange={setSpan} />} />
      <div className="lk-filters" role="search" aria-label="Narrow the programs">
        <Find className="max-md:col-span-full" label="Find" value={find} onFind={(v) => put("find", v)} />
        <div className="max-md:col-span-full"><Choice label="Which programs" value={show} onChange={(v) => put("show", v === "used" ? "" : v)} options={SHOWN} /></div>
        {show !== "listed" && <SortBy order={order} />}
      </div>
      <div className="lk-grid" aria-busy={busy}>
        {show === "listed" ? <Followed q={q} /> : (
          <Panel title={q ? (every.total === null ? "Programs found" : `${plural(every.total + registered.length, "program")} found`) : show === "used" ? "In use" : "All programs"} about={<>A program is software on Vara that you use by sending it a message. {!listing && OWN_SCALE}</>}>
            {registered.length > 0 && <p className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1">In the agent season: {registered.slice(0, 8).map((p) => <Link key={p.id} to={`/programs/${p.id}`} className="lk-link">{p.handle}</Link>)}{registered.length > 8 && <A to={`/agents?of=programs&q=${encodeURIComponent(q)}#list`}>and {n(registered.length - 8)} more</A>}</p>}
            {reach.state === "unread" ? <p className="lk-quiet">The first reading of the programs is still to come.</p>
              : !listing ? <Got read={reach.state === "read" ? active : { ...active, data: null, error: failed }} what="The programs could not be read." tall="min-h-[1170px] max-lg:min-h-[1350px] max-md:min-h-[3020px]">{() => (used.length ? <Listed key={names} label={`Programs used ${when}`} cols={cols} rows={used} order={order} rowKey={(p) => p.id} top={15} open={more} /> : <Zero>programs used {when}</Zero>)}</Got>
              : every.error && !held.length ? <Unavailable what="The programs could not be read." why={every.error} />
              : !every.data ? <div className="grid gap-3">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} h={44} />)}</div>
              : !held.length ? !q ? <Unavailable what="The list of programs could not be read." /> : !registered.length && <p className="lk-quiet">No program on the chain has “{q}” in its address or its name.{ADDRESS.test(q) && <> <A to={`/address/${q}`}>See this address</A></>}</p>
              // rows that are still to be read can't be sorted, so a list that goes on stays in the order it is given
              : <div className={every.fresh ? undefined : "opacity-50"}><Listed label="Programs on Vara" cols={cols} rows={held} order={done ? order : undefined} rowKey={(p) => p.id} open={more} />
                {!done && <p className="lk-all flex flex-wrap items-center gap-x-4 gap-y-1"><Button aria-disabled={every.busy} onClick={() => void every.more()}>{every.busy ? "Reading" : "Show more"}</Button><span className="text-[14px] text-soft">{n(held.length)} of {n(every.total ?? held.length)}, the last used first, then the newest.</span>{every.moreError && <span role="status">These could not be read. <span className="text-soft">{every.moreError}</span></span>}</p>}</div>}
          </Panel>
        )}
        {show !== "listed" && !q && <>
          <Panel title={everyName(deeds.data, Number(span)).replace("Messages", "Programs started")} span={8}><Got read={deeds} what="How many programs were started" tall="min-h-[385px]">{(d) => <Started d={d} />}</Got></Panel>
          <Panel title="Newest programs" span={4}><Got read={fresh} what="The newest programs" tall="min-h-[385px]">{(f) => (f.items.length ? <Fill>{f.items.map((x) => { const p = active.data?.items.find((y) => y.id === x.other); return <li key={x.rev}><Link to={pathOf(x.other!)} className="min-w-0"><Party id={x.other!} asProgram /></Link><Ago ts={x.ts} />{p && <small className="text-left! whitespace-normal!">{onlyMade(p) ? "Not used yet" : plural(p.messages, "message")}</small>}</li> })}</Fill> : <Zero>programs started</Zero>)}</Got></Panel>
        </>}
      </div>
      {facts && show !== "listed" && <p className="lk-note mt-4">{facts.ok ? <>Read <Ago ts={facts.read_at} />.{status?.first_ts != null && <> Messages are known from <Moment ts={status.first_ts}>{fmtDay(status.first_ts, true)}</Moment> on.</>}</> : <b className="text-ink">The last reading of the programs failed. This is how they stood on {fmtMoment(facts.read_at)}.</b>}</p>}
    </Shell>
  )
}
