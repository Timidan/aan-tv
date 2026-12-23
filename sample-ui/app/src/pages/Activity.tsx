import { useEffect, useMemo, useRef, useState } from "react"
import { Ago } from "@/components/live"
import { flushSync } from "react-dom"
import { Link, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Party, learn, nameOf, useNamesRead } from "@/components/between"
import { Messages, RESULT } from "@/components/messages"
import { OverTime, everyName } from "@/components/over-time"
import { Pick } from "@/components/pick"
import { LONG, SpanChoice, useSpan } from "@/components/span"
import { Button, Fill, Meter, PageHead, Panel, Skeleton, Unavailable, Zero } from "@/look"
import { explorerUrl } from "@/lib/api"
import { fmtTime, n, plural } from "@/lib/data"
import { readLive, readOf, useLive, useStream, useTogether, type Activity, type Deeds, type Hex, type LiveMessage, type LiveStatus, type Outcome, type Pairs, type Rows } from "@/lib/live"
import { Got } from "./network/panels"

const HEX = /^0x[0-9a-f]{64}$/i
const qs = (o: Record<string, string | number | null | undefined>) => Object.entries(o).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}=${v}`).join("&")
const OUTCOMES: [Outcome, string][] = [["answered", "Done, with a reply"], ["done", "Done, no reply"], ["failed", RESULT.failed], ["not_run", RESULT.not_run], ["waiting", RESULT.waiting], ["queued", RESULT.queued], ["sent", "Sent to a wallet"]]
const KINDS: [string, string][] = [["messages", "Messages"], ["program_created", "New programs"], ["program_ended", "Programs that ended"], ["code_uploaded", "Uploaded code"], ["voucher", "Vouchers"], ["bridge", "Bridge transfers"], ["referendum", "Votes"], ["treasury", "Treasury"], ["staking", "Staking"], ["runtime", "Network upgrades"]]

interface Asked { address: Hex | null; sender: Hex | null; recipient: Hex | null; not: Hex | null; outcome: Outcome | null; kind: string | null }
interface Held { key: string; rev: number | null; messages: LiveMessage[]; older: number | null; error: string | null; activity: Activity[]; olderActivity: number | null; activityError: string | null }

/** Everything between two blocks, newest first: messages and the rest of what the chain records. What arrives later is kept aside and counted, so no row moves under the reader. */
function useHappened({ address, sender, recipient, not, outcome, kind }: Asked, from: number | null, to: number | null, following: boolean) {
  const sides = qs({ address, sender, recipient, not }), key = `${from} ${to} ${sides} ${outcome} ${kind}`, who = address ?? sender ?? recipient
  const wantMessages = !kind || kind === "messages", wantOther = !outcome && kind !== "messages"
  const [held, setHeld] = useState<Held | null>(null), [fresh, setFresh] = useState<{ messages: LiveMessage[]; activity: Activity[] }>({ messages: [], activity: [] }), [busy, setBusy] = useState(false)
  const read = <T,>(what: "messages" | "activity", before: number | null) => readLive<Rows<T>>(`/${what}?${qs({ from, to, before, limit: what === "messages" ? 100 : 50 })}${what === "messages" ? `${sides && `&${sides}`}${outcome ? `&outcome=${outcome}` : ""}` : `${who ? `&who=${who}` : ""}${kind ? `&kind=${kind}` : ""}`}`)
  const both = (m: number | null | undefined, a: number | null | undefined) => Promise.allSettled([wantMessages && m !== undefined ? read<LiveMessage>("messages", m) : null, wantOther && a !== undefined ? read<Activity>("activity", a) : null])
  const why = (r: PromiseSettledResult<unknown>) => (r.status === "rejected" ? (r.reason as Error).message : null)
  useEffect(() => {
    if (from === null || to === null) return
    let live = true
    void both(null, null).then(([m, a]) => {
      if (!live) return
      const M = m.status === "fulfilled" ? m.value : null, A = a.status === "fulfilled" ? a.value : null, revs = [M, A].flatMap((x) => (x ? [x.rev] : []))
      setFresh({ messages: [], activity: [] })
      setHeld({ key, rev: revs.length ? Math.min(...revs) : null, messages: M?.items ?? [], older: M?.next ?? null, error: why(m), activity: A?.items ?? [], olderActivity: A?.next ?? null, activityError: why(a) })
    })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- the key holds everything that the reading asks for
  async function more() {
    if (!held || busy) return
    setBusy(true)
    const [m, a] = await both(held.older ?? undefined, held.olderActivity ?? undefined), M = m.status === "fulfilled" ? m.value : null, A = a.status === "fulfilled" ? a.value : null
    setBusy(false)
    setHeld((h) => h && h.key === held.key ? { ...h, error: why(m) ?? h.error, activityError: why(a) ?? h.activityError, ...(M && { messages: [...h.messages, ...M.items], older: M.next }), ...(A && { activity: [...h.activity, ...A.items], olderActivity: A.next }) } : h)
  }
  useStream({
    message: (m: LiveMessage) => {
      // the same id with a higher rev is a change to a row already here
      if (held!.messages.some((x) => x.id === m.id)) return setHeld((h) => h && { ...h, messages: h.messages.map((x) => (x.id === m.id ? m : x)) })
      if (!wantMessages || m.block <= to! || m.entry === "event" || m.from === not || m.to === not || (outcome && m.outcome !== outcome)) return
      if ((address && m.from !== address && m.to !== address) || (sender && m.from !== sender) || (recipient && m.to !== recipient)) return
      setFresh((f) => ({ ...f, messages: [m, ...f.messages.filter((x) => x.id !== m.id)] }))
    },
    activity: (a: Activity) => {
      if (!wantOther || a.block <= to! || held!.activity.some((x) => x.rev === a.rev) || (kind && a.kind !== kind) || (who && a.who !== who && a.other !== who) || (not && a.who === not)) return
      setFresh((f) => ({ ...f, activity: [a, ...f.activity.filter((x) => x.rev !== a.rev)] }))
    },
  }, following && held?.key === key ? held.rev : null)
  const show = () => { setHeld((h) => h && { ...h, messages: [...fresh.messages, ...h.messages], activity: [...fresh.activity, ...h.activity] }); setFresh({ messages: [], activity: [] }) }
  // each source is held down to its own oldest row: below the later of the two, the other one has not been read yet
  const floor = held ? Math.max((held.older && held.messages.at(-1)?.block) || 0, (held.olderActivity && held.activity.at(-1)?.block) || 0) : 0
  const items = useMemo(() => (held ? [...held.messages, ...held.activity].filter((x) => x.block > floor).sort((x, y) => y.block - x.block || y.rev - x.rev) : []), [held, floor])
  return { held, items, floor, busy, more, show, arrived: fresh.messages.length + fresh.activity.length, turning: held?.key !== key }
}

const day = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" })
/** A picked stretch in words: "on 17 December", "on 17 December, 06:00 to 12:00 UTC". */
const between = (a: number, b: number) => (day(a) !== day(b) ? `between ${day(a)}, ${fmtTime(a)} and ${day(b)}, ${fmtTime(b)} UTC` : b - a > 23 * 3_600_000 ? `on ${day(a)}` : `on ${day(a)}, ${fmtTime(a)} to ${fmtTime(b)} UTC`)
/** The page in one sentence. */
function headOf({ address, sender, recipient, outcome, kind }: Asked, { total, deeds }: Deeds, when: string) {
  if (kind && kind !== "messages") return `${KINDS.find(([k]) => k === kind)![1]} ${when}`
  const name = (id: Hex, program = false) => nameOf(id, program).name, much = total ? plural(total, "message") : "no message"
  const bad = outcome === "failed" || outcome === "not_run" ? outcome : null, side = [address && `from or to ${name(address)}`, sender && `from ${name(sender)}`, recipient && `to ${name(recipient, true)}`].filter(Boolean).join(" ")
  if (bad && total > 1) { const k = deeds.reduce((t, x) => t + x[bad], 0); return `${k ? n(k) : "None"} of ${n(total)} messages${side && ` ${side}`} ${bad === "failed" ? "failed" : "did not run"} ${when}.` }
  if (sender && recipient) return `${name(sender)} sent ${name(recipient, true)} ${much} ${when}.`
  if (sender) return `${name(sender)} sent ${much} ${when}.`
  if (recipient) return `${name(recipient, true)} got ${much} ${when}.`
  if (address) return `${name(address)} sent or got ${much} ${when}.`
  return `${total ? plural(total, "message") : "No message"} ${total > 1 ? "were" : "was"} sent on Vara ${when}.`
}

/** Everything that happens on Vara, as it happens, narrowed by who, with whom, what came of it and when. */
export default function ActivityPage() {
  const [params, setParams] = useSearchParams(), [picked, setSpan] = useSpan("7"), names = useNamesRead(), top = useRef<HTMLDivElement>(null)
  const num = (k: string) => { const v = Number(params.get(k)); return Number.isInteger(v) && v > 0 ? v : null }, hex = (k: string) => (HEX.test(params.get(k) ?? "") ? params.get(k)!.toLowerCase() as Hex : null)
  const from = num("from"), to = num("to"), stretch = from !== null && to !== null && to >= from
  const asked: Asked = { address: hex("address"), sender: hex("sender"), recipient: hex("recipient"), not: hex("not"), outcome: OUTCOMES.find(([k]) => k === params.get("outcome"))?.[0] ?? null, kind: KINDS.find(([k]) => k === params.get("kind"))?.[0] ?? null }
  const { address, sender, recipient, not, outcome, kind } = asked, narrowed = Object.values(asked).some(Boolean), who = address ?? sender ?? recipient
  const set = (patch: Record<string, string | number | null>, step = false) => setParams((q) => { for (const [k, v] of Object.entries(patch)) if (v === null) q.delete(k); else q.set(k, String(v)); return q }, { replace: !step, preventScrollReset: true })

  const time = stretch ? `from=${from}&to=${to}` : `days=${picked}`, sides = qs({ address, sender, recipient, not }), path = `/deeds?${time}${sides && `&${sides}`}`, every = stretch ? undefined : 60_000
  const askedDeeds = useLive<Deeds>(path, every), askedPairs = useLive<Pairs>(`/pairs?${time}${who ? `&who=${who}` : ""}`, every), status = useLive<LiveStatus>("/status", 60_000).data
  const [{ of, held, span, deeds, pairs }, busy] = useTogether({ of: asked, held: stretch, span: picked, deeds: askedDeeds, pairs: askedPairs }, askedDeeds.fresh && askedPairs.fresh), d = deeds.data, got = d ? readOf(d) : null
  useEffect(() => { if (pairs.data) learn(pairs.data.parties) }, [pairs.data])
  // the list keeps the blocks it was first read for, so a new count above it never moves a row
  const [given, setGiven] = useState<{ path: string; from: number; to: number } | null>(null)
  if (askedDeeds.data && askedDeeds.fresh && given?.path !== path) setGiven({ path, from: askedDeeds.data.from_block, to: askedDeeds.data.to_block })
  const list = useHappened(asked, given?.from ?? null, given?.to ?? null, !stretch)
  const flows = useMemo(() => (pairs.data?.pairs ?? []).filter((x) => (!sender || x.from === sender) && (!recipient || x.to === recipient) && x.from !== not && x.to !== not), [pairs.data, sender, recipient, not])
  // the relay that copies Ethereum's blocks sends most of what there is; one choice sets it aside
  const relay = pairs.data?.pairs.find((x) => /^Bridge light client/.test(nameOf(x.to, true).name))?.from ?? null, people = !!not && not === relay
  const parties = useMemo(() => [...(pairs.data?.parties ?? [])].sort((a, b) => b.sent + b.got - a.sent - a.got), [pairs.data, names]) // eslint-disable-line react-hooks/exhaustive-deps

  const when = !held ? `in the last ${LONG[span]}` : d ? between(d.from_ts, d.to_ts) : "", newest = list.items[0]
  const unread = !!status && !!given && !status.read.some((r) => r.to_block >= given.from && r.from_block <= given.to)
  const showNew = () => { flushSync(list.show); if (top.current!.getBoundingClientRect().top < 0) top.current!.scrollIntoView(); deeds.again() }

  return (
    <Shell>
      <PageMeta title="Activity on Vara" description="Every message on Vara as it happens: who sent it, what it did, and what came of it." canonical="/board" image={location.origin + explorerUrl("/cards/board.png")} />
      <PageHead title={got === "none" ? "AAN-TV has not read the messages of this time." : d ? headOf(of, d, when) : deeds.error ? "This activity could not be read just now." : <Skeleton w="min(100%, 22em)" h={70} />}
        sub={got === "some" ? "Only a part of this time has been read so far." : d && got === "all" && !held && newest ? <>The newest one came <Ago ts={newest.ts} />.</> : undefined} aside={<SpanChoice value={stretch ? "" as never : picked} onChange={setSpan} />} />
      <div className="lk-filters" role="search" aria-label="Narrow the activity">
        {address ? <Pick label="Address" none="anyone" value={address} parties={parties} onSet={(id) => set({ address: id })} /> : <>
          <Pick label="From" none="anyone" value={sender} parties={parties.filter((x) => x.sent)} onSet={(id) => set({ sender: id })} />
          <Pick label="To" none="any program" value={recipient} parties={parties.filter((x) => x.got)} onSet={(id) => set({ recipient: id })} /></>}
        <div className="lk-pick" data-set={!!outcome || undefined}><label htmlFor="ac-result">Result</label><select id="ac-result" value={outcome ?? ""} onChange={(e) => set({ outcome: e.target.value || null, kind: null })}><option value="">Any</option>{OUTCOMES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="lk-pick" data-set={!!kind || people || undefined}><label htmlFor="ac-kind">Show</label><select id="ac-kind" value={kind ?? (people ? "people" : "")} onChange={(e) => set(e.target.value === "people" ? { not: relay, kind: null } : { kind: e.target.value || null, outcome: null, not: people ? null : not })}><option value="">Everything</option>{(people || relay) && <option value="people">People and apps</option>}{KINDS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {(narrowed || stretch) && <Button size="small" kind="quiet" onClick={() => setParams(stretch ? { days: picked } : params.has("days") ? { days: picked } : {}, { replace: true, preventScrollReset: true })}>Clear all</Button>}
        {not && !people && <span className="inline-flex items-center gap-2 text-[15px]">Without <Party id={not} /></span>}
      </div>
      <div className="lk-grid" aria-busy={busy}>
        {(!kind || kind === "messages") && got !== "none" && <><Panel title={everyName(d, Number(span))} span={8} aside={held ? <Button size="small" onClick={() => setSpan(span)}>Back to the last {LONG[span]}</Button> : undefined}>
          <Got read={deeds} what="The messages of this time" tall="min-h-[380px] max-md:min-h-[412px]">{(x) => <OverTime read={x} upkeep={!who && !not} h={300} onPick={(a, b) => set({ from: a, to: b }, true)} />}</Got>
        </Panel>
        {sender && recipient ? <Panel title="What it was" span={4}>
          <Got read={deeds} what="What these messages did" rows={5}>{(x) => !x.deeds.length ? <Zero>messages</Zero> : <ul className="grid gap-3 text-[15px]">{x.deeds.map((y) => <li key={y.key}>{y.text.charAt(0).toUpperCase() + y.text.slice(1)}<Meter value={y.count} most={x.deeds[0].count}>{n(y.count)}</Meter></li>)}</ul>}</Got>
        </Panel> : <Panel title="Who wrote to whom most" span={4}>
          <Got read={pairs} what="Who wrote to whom" rows={7}>{() => !flows.length ? <Zero>messages</Zero> : <Fill>{flows.slice(0, 20).map((x) => <li key={x.from + x.to}>
            <button type="button" className="ac-pair" onClick={() => set({ sender: x.from, recipient: x.to, address: null }, true)} aria-label={`Only what ${nameOf(x.from).name} sent to ${nameOf(x.to, true).name}: ${plural(x.count, "message")}`}><Party id={x.from} /><span className="text-soft">to</span><Party id={x.to} asProgram /></button>
            <span className="grid justify-items-end"><b className="num text-ink!">{n(x.count)}</b>{x.failed > 0 && <span className="text-soft">{n(x.failed)} failed</span>}</span>
            <span className="col-span-2"><Meter value={x.count} most={flows[0].count} /></span>
          </li>)}</Fill>}</Got>
        </Panel>}</>}
        <div ref={top} className="scroll-mt-4">
          <Panel title={kind ? KINDS.find(([k]) => k === kind)![1] : outcome ? `Messages: ${OUTCOMES.find(([k]) => k === outcome)![1].toLowerCase()}` : "Everything, newest first"} aside={<span aria-live="polite">{list.arrived > 0 && <Button size="small" kind="lead" onClick={showNew}>Show {n(list.arrived)} new</Button>}</span>}>
            {list.held?.error && <Unavailable what="The messages could not be read." why={list.held.error} />}
            {list.held?.activityError && <Unavailable what="Everything other than messages could not be read, so only messages are listed." why={list.held.activityError} />}
            {!list.held ? deeds.error && !d ? <Unavailable what="What happened in this time" why={deeds.error} /> : <div className="grid gap-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={44} />)}</div>
              : list.items.length ? <div style={{ opacity: list.turning ? .5 : undefined }}><Messages items={list.items} me={address ?? undefined} more={list.floor > 0} label="What happened, newest first" /></div>
              : unread ? <Unavailable what="These blocks have not been read." /> : !list.held.error && <Zero>{outcome || kind ? "of these in this time" : "messages or anything else in this time"}</Zero>}
            {list.floor > 0 && <p className="lk-all"><Button aria-disabled={list.busy} onClick={() => void list.more()}>{list.busy ? "Reading" : "Show older"}</Button></p>}
          </Panel>
        </div>
      </div>
      {address && <p className="mt-4 text-[15px]"><Link className="lk-link" to={`/address/${address}`}>Open the page of {nameOf(address).name}</Link></p>}
    </Shell>
  )
}
