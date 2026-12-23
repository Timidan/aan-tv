import { useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Party, fmtBlock } from "@/components/between"
import { headline } from "@/components/vara"
import { Until } from "@/components/live"
import { Term } from "@/components/Term"
import { Find, Reading, Select, WaitingAmount, commas } from "@/components/waiting/parts"
import { ADDRESS, ALL_KINDS, actorOf, ends, estimate, span, stopsOf, things, throughOld, useWho, wants, type Actor } from "@/components/waiting/words"
import { A, Button, Copy, Meter, None, PageHead, Panel, Skeleton, Table, Unavailable, Zero } from "@/look"
import { fmtMonth, momentTip, n, short, plural } from "@/lib/data"
import { readLive, useLive, type BridgePage, type LiveStatus, type Read, type Waiting, type WaitingKind, type WaitingList } from "@/lib/live"
import { MEANS, eras } from "@/lib/plain"

const MONTH = 30 * 86_400_000, LONG = 5 * 365 * 86_400_000, SHOWN = 15
const CAN: [Actor, string][] = [["anyone", "Anyone"], ["owner", "Owner"], ["reader", "Receiver"], ["voters", "Voters"], ["backers", "Backers"], ["relayer", "Relay"], ["nobody", "Nobody yet"]]
const KINDS: Record<WaitingKind, string> = { bridge: "transfers to Ethereum", voucher: "vouchers", mailbox: "unread messages", referendum: "votes", validator: "idle validators", payout: "staking rewards", spend: "treasury payments" }
/** Only the address can be wrong in this request, so a refusal (400) is about it. */
const readWaiting: Read = (path, signal) => readLive<never>(path, signal).catch((e: Error & { status?: number }) => { throw e.status === 400 ? new Error("This is not a Vara address.") : e })
const nonces = (w: Waiting) => String(w.facts.nonces ?? "").split(", ").filter(Boolean)

/** The bridge gives an amount in other tokens only in the title. */
const LEFT = /^([\d.,\s]+[A-Z]+) left for Ethereum and has not arrived/
interface Row { key: string; w: Waiting; name: string; note?: string; many?: Waiting[]; amount: ReactNode; worth: bigint }
/** What waits, in a few words. The amount has its own column. */
function nameOf(w: Waiting): string {
  const c = w.kind === "voucher" ? Number(w.facts.vouchers ?? 1) : nonces(w).length
  if (w.kind === "voucher") return w.until_block !== null ? "A voucher with VARA left in it" : c > 1 ? `${n(c)} vouchers that ran out with VARA in them` : "A voucher that ran out with VARA in it"
  if (w.kind === "bridge" && w.value !== null) return c > 1 ? `${n(c)} transfers to Ethereum nobody has finished` : "A transfer to Ethereum nobody has finished"
  if (w.kind === "bridge" && LEFT.test(w.title)) return "A transfer to Ethereum that cannot arrive yet"
  if (w.kind === "referendum") return `Vote ${w.key.split(":")[1]}: ${commas(wants(w)).replace(/^Pay [\d.,]+.VARA from/, "pay from").replace("…", "\u2060…\u2060")}`
  if (w.kind === "validator") return commas(w.title).replace(/for \d+ eras? in a row/, `for ${eras(Number(w.facts.silent_eras))}`)
  return commas(w.title)
}
const rowOf = (w: Waiting): Row => ({ key: w.key, w, name: nameOf(w), note: w.kind === "referendum" && w.facts.then ? String(w.facts.then) : undefined, amount: w.value && w.value !== "0" ? <WaitingAmount kind={w.kind} value={w.value} /> : (w.kind === "bridge" && commas(LEFT.exec(w.title)?.[1] ?? "")) || null, worth: BigInt(w.value ?? 0) })
/** Several alike as one row that opens to the list. */
function gathered(key: string, name: string, many: Waiting[]): Row {
  const w = many.reduce((a, x) => ((x.until_block ?? x.since_block)! < (a.until_block ?? a.since_block)! ? x : a)), worth = many.reduce((a, x) => a + BigInt(x.value ?? 0), 0n)
  return { key, w, name, many, amount: worth ? <WaitingAmount kind={w.kind} value={worth.toString()} /> : null, worth }
}
const hrefOf = (w: Waiting) => (w.kind === "mailbox" ? `/message/${w.facts.message}` : w.kind === "validator" ? `/staking?who=${w.who}` : w.href)
/** The rows in the order given, with the messages one wallet has not read as one, and the transfers through the bridge's old contract last. */
function rowsOf(items: Waiting[], today?: string): Row[] {
  const old = throughOld(items, today), mail = new Map<string | null, Waiting[]>()
  for (const w of items) if (w.kind === "mailbox") mail.set(w.who, [...(mail.get(w.who) ?? []), w])
  const rest = items.flatMap((w) => {
    if (old.length > 1 && old.includes(w)) return []
    const same = w.kind === "mailbox" ? mail.get(w.who)! : [w]
    return same.length < 2 ? [rowOf(w)] : same[0] === w ? [gathered(w.key, `${n(same.length)} messages left for this wallet`, same)] : []
  })
  return old.length > 1 ? [...rest, gathered("earlier", `${n(old.reduce((a, w) => a + nonces(w).length, 0))} transfers through the bridge's old contract nobody has finished`, old)] : rest
}

const Numbers = ({ w }: { w: Waiting }) => <span className="text-soft">{nonces(w).length > 1 ? "Transfers" : "Transfer"} {nonces(w).map((x, i) => <span key={x}>{i > 0 && ", "}<Link className="lk-link" to={`/bridge/${x}`}>{x}</Link></span>)}</span>
/** Everything else that is known of one row: what to do, since when, until when, and where it is read about. */
function More({ row: { w, many }, now }: { row: Row; now: number }) {
  const stops = many && w.kind === "bridge" && stopsOf(many)
  if (many) return <div className="wt-under">
    <p>{w.kind === "mailbox" ? `${commas(w.action ?? "Nobody can act on them yet")}.` : <>Anyone can finish each with one transaction on Ethereum. The WVARA it pays is not the WVARA the bridge takes today.{stops && ` ${stops} to pause the old bridge ${stops === "An order" ? "waits" : "wait"} for proof, and once one is carried out none of these can be finished.`}</>}</p>
    <ul className="lk-rows wt-list">{many.map((x) => <li key={x.key}>{x.kind === "mailbox" ? <><Link to={hrefOf(x)}>{x.other ? <>Message from <Party id={x.other} asProgram /></> : "Message"}</Link><span className="num" data-tip={estimate(x.until_ts)}>{x.until_ts !== null && (x.until_ts > now ? `ends in ${span(x.until_ts - now)}` : "ends now")}</span></>
      : <><span><Party id={x.who!} /> <Numbers w={x} /></span><span className="num"><WaitingAmount kind={x.kind} value={x.value} /></span></>}</li>)}</ul>
  </div>
  return <div className="wt-under">
    <p>{w.action === null ? "Nobody can act on it yet." : `${commas(w.action)}.`}{w.kind === "bridge" && nonces(w).length > 1 && <> <Numbers w={w} /></>}</p>
    <p className="wt-line">{w.since_block !== null && <span data-tip={w.since_ts === null ? undefined : momentTip(w.since_ts)}>Since block {fmtBlock(w.since_block)}</span>}{w.until_block !== null && <span data-tip={estimate(w.until_ts)}>Until block {fmtBlock(w.until_block)}{w.until_ts !== null && w.until_ts > now && `, in ${span(w.until_ts - now)}`}</span>}<Button size="small" to={hrefOf(w)}>{w.kind === "referendum" ? "Open the vote" : w.kind === "mailbox" ? "Open the message" : w.kind === "validator" ? "Open the validator" : w.href.startsWith("/bridge") ? "Open the transfer" : "Open the address"}</Button></p>
    {w.kind === "voucher" && <p className="text-soft">Voucher: {MEANS.voucher.charAt(0).toLowerCase() + MEANS.voucher.slice(1)}</p>}
  </div>
}

/** The heading: what closes next, or what waits on the one address asked about. */
function headOf(rows: Waiting[], now: number, who: string | null, whole: boolean) {
  const dated = rows.filter(ends).sort((a, b) => a.until_ts! - b.until_ts!), soon = dated.filter((w) => w.until_ts! < now + MONTH + 43_200_000), first = soon[0] && (soon[0].until_ts! > now ? `in ${span(soon[0].until_ts! - now)}` : "now")
  if (!rows.length) return !whole ? "Nothing was found, but not everything could be read." : who ? "Nothing on Vara is waiting on this address." : "Nothing on Vara is waiting."
  const all = things(rows), near = things(soon)
  const tip = estimate(soon[0]?.until_ts ?? null)
  if (who) return <span data-tip={tip}>{`${plural(all, "thing")} ${all === 1 ? "waits" : "wait"} on this address.${first ? ` The first ends ${first}.` : ""}`}</span>
  return near ? <span data-tip={tip}>{`${near === 1 ? "One thing" : `${n(near)} things`} on Vara ${near === 1 ? `ends ${first}` : `end within a month, the first ${first}`}.`}</span> : `${plural(all, "thing")} ${all === 1 ? "waits" : "wait"} on Vara. None ends within a month.`
}

/** Everything on Vara that stays open until somebody acts or a block passes, the soonest to end first. */
export default function WaitingPage() {
  const [who, setWho] = useWho(), [params, setParams] = useSearchParams(), [typed, setTyped] = useState<string | null>(null)
  const kind = params.get("kind") ?? "", can = params.get("can") ?? "", at = params.get("at")
  const set = (patch: Record<string, string>) => setParams((p) => { for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k); return p }, { replace: true, preventScrollReset: true })
  const status = useLive<LiveStatus>("/status", 60_000).data, asked = who && encodeURIComponent(who)
  const list = useLive<WaitingList>(`/waiting${asked ? `?who=${asked}` : ""}`, 60_000, readWaiting), bridge = useLive<BridgePage>("/bridge?limit=1")
  // which rows are gathered depends on the contract the bridge uses today, so nothing is drawn before that is known or has failed
  const data = list.fresh && (bridge.data || bridge.error) ? list.data : null, items = data?.items ?? [], now = data ? Math.max(data.read_at, status?.head_ts ?? 0) : 0, whole = !!data && !data.unread.length && !data.failed.length
  const one = at ? items.find((w) => w.key === at) : undefined
  // of the chosen kind, and the chosen one stays so that it can be let go
  const actors = CAN.map(([k, name]) => [k, name, things(items.filter((w) => actorOf(w) === k && (!kind || w.kind === kind)))] as const).filter(([k, , count]) => count || k === can)
  const asks = items.filter((w) => (!kind || w.kind === kind) && (!can || actorOf(w) === can)), today = bridge.data?.items.find((t) => !t.replaced)?.contract
  const rows = one ? [rowOf(one)] : rowsOf(asks, today)
  const feeds: [string, string, string][] = [["Calendar", `/v1/live/calendar.ics${asked ? `?who=${asked}` : ""}`, "Everything that ends, on the day it is due."], ["RSS feed", `/v1/live/feed.xml?kind=waiting${asked ? `&address=${asked}` : ""}`, "Everything here, and each change to it."]]
  const down = (h: number): ReactNode => (list.error ? <Unavailable what="What is waiting" why={list.error} /> : <Skeleton h={h} />)
  const find = (text: string) => { const v = text.trim(); if (!v || ADDRESS.test(v)) { setTyped(null); setWho(v || null) } else setTyped(text) }

  const none = !!who && !kind && whole && !items.length
  return (
    <Shell>
      <PageMeta title="Waiting" description="Everything on Vara that is still open: what ends next, who it belongs to, and who can act." canonical="/waiting" />
      <PageHead title={data ? headOf(items, now, who, whole) : list.error ? list.error === "This is not a Vara address." ? list.error : "What is waiting could not be read just now." : <Skeleton w="min(100%, 24em)" h={36} />} sub={none ? <A to={`/address/${asked}`}>Everything about this address</A> : undefined} />
      <div className="lk-filters" role="search" aria-label="Choose what to show">
        <Find label="Only mine" hint="paste your address" value={typed ?? who ?? ""} error={typed !== null && "That is not a whole Vara address yet."} onChange={find} />
        <Select label="Show" value={kind} onChange={(v) => set({ kind: v, at: "" })} options={[["", "Everything"], ...ALL_KINDS.map((k) => [k, KINDS[k][0].toUpperCase() + KINDS[k].slice(1)] as const)]} />
      </div>
      <div className="lk-grid">
        {(data ? items.length > 0 : !list.error) && <Panel title="Who can act" span={7}>
          {data ? <div className="wt-states wt-actors" role="group" aria-label="Show only what this one can act on">
            {actors.map(([k, name, count]) => <button key={k} type="button" aria-pressed={can === k} onClick={() => set({ can: can === k ? "" : k, at: "" })}>{name}<Meter value={count} most={Math.max(...actors.map((x) => x[2]))} /><span className="num">{n(count)}</span></button>)}
          </div> : down(172)}
        </Panel>}
        {/* neither answers while a kind is unread: half a list would read as the rest being closed */}
        {(data ? !data.unread.length : !list.error) && <Panel title="Follow it" id="follow" span={data && !items.length ? undefined : 5}>
          {data ? <ul className="wt-feeds">{feeds.map(([name, path, holds]) => <li key={name}><span><a className="lk-link" href={path}>{name}</a><small>{holds}</small></span><Copy text={location.origin + path} label="Copy link" /></li>)}</ul> : down(90)}
        </Panel>}
        {!none && <Panel title={one ? "The one you opened" : who ? "Waiting on this address" : "What waits"} id="waits" aside={one ? <Button size="small" onClick={() => set({ at: "" })}>Show all {n(things(items))}</Button> : who && data ? <A to={`/address/${asked}`}>Everything about this address</A> : undefined}>
          {!data ? down(700) : !rows.length ? kind && data.unread.includes(kind as Waiting["kind"]) ? <Unavailable what={`Whether any ${KINDS[kind as Waiting["kind"]]} wait`} /> : <Zero>{kind ? KINDS[kind as Waiting["kind"]] : "things"} waiting here</Zero>
            : <Table label="What waits, the soonest to end first" rows={rows} rowKey={(r) => r.key} top={SHOWN} every={plural(things(asks), "thing")} open={(r) => <More row={r} now={now} />} cols={[
              { head: "What", width: "38%", by: (r) => r.name, cell: (r) => <span className="wt-what" data-tip={[r.w.who, r.w.other].find((id) => id && r.name.includes(short(id))) ?? undefined}>{headline(r.name)}{r.note && <small>{r.note}</small>}</span> },
              { head: "Whose", tip: "The address this wait affects or the person who proposed the vote.", width: "20%", wide: true, cell: (r) => (r.many && r.key === "earlier" ? `${n(new Set(r.many.map((w) => w.who)).size)} senders` : r.w.who ? <Link to={`/address/${r.w.who}`} className="font-normal!"><Party id={r.w.who} />{r.w.kind === "referendum" && <small className="block text-[14px] text-soft">asked for it</small>}</Link> : <None>Nobody's</None>) },
              { head: "Amount", width: "16%", num: true, wide: true, by: (r) => Number(r.worth), cell: (r) => r.amount ?? <None /> },
              { head: "Who can act", width: "13%", wide: true, cell: (r) => { const [k, name] = CAN.find(([x]) => x === actorOf(r.w))!; return k === "relayer" ? <Term word="relay">{name}</Term> : name } },
              { head: "Ends in", tip: "The estimated time until the next change or deadline.", width: "13%", num: true, wide: true, by: ({ w }) => -(w.until_ts ?? Infinity), cell: ({ w }) => <span className="wt-when" data-tip={estimate(w.until_ts)}>{w.until_ts === null ? "No end" : w.until_ts > now + LONG ? "No end soon" : w.until_ts > now ? w.until_ts - now < MONTH * 2 ? <Until ts={w.until_ts} /> : span(w.until_ts - now) : "Now"}{w.since_ts !== null && w.until_ts === null && <small data-tip={momentTip(w.since_ts)}>since {fmtMonth(w.since_ts)}</small>}</span> },
            ]} />}
        </Panel>}
      </div>
      {data && <Reading status={status} unread={data.unread} failed={data.failed} block={data.block} at={data.read_at} />}
    </Shell>
  )
}
