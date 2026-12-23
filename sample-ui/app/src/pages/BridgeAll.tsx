import { useState } from "react"
import { Logo } from "@/components/Logo"
import { Ago, Sum } from "@/components/live"
import { Link, useNavigate, useNavigationType, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Party } from "@/components/between"
import { Term } from "@/components/Term"
import { STANDS, Eth, Find, Reading, Select, Stands, carries, pausedSay } from "@/components/waiting/parts"
import { A, Button, Columns, Figure, PageHead, Panel, Skeleton, Table, Unavailable, Zero, type Column } from "@/look"
import { about, dollars, figure, n, plural, sumTip } from "@/lib/data"
import { stopsOf, things, throughOld } from "@/components/waiting/words"
import { readLive, useLive, type BridgePage as Bridge, type BridgeSums, type BridgeTransfer, type LiveStatus, type WaitingList } from "@/lib/live"

/** The older transfers a reader asked for, so that Back finds them. */
let kept: { path: string; items: BridgeTransfer[]; next: number | null; error?: string } | null = null

const PAGE = 20, STATES = ["ready", "needs_root", "unknown", "delivered"] as const
const month = (m: string, long?: boolean) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", month: long ? "long" : "short", year: long ? "numeric" : undefined })

const columns = (months: BridgeSums["months"], now: string, carried: ReturnType<typeof totals>): Column[] => months.map((m, i) => ({
  label: month(m.month, true), tick: i === 0 || m.month.endsWith("-01") ? `${month(m.month)} ${m.month.slice(0, 4)}` : month(m.month), partial: m.month === now ? "so far" : undefined,
  values: [true, false].map((vara) => m.tokens.filter((t) => (t.token === "WVARA") === vara).reduce((a, t) => a + t.count, 0)),
  more: m.tokens.map((t) => (t.token ? [carried.find((x) => x.contract === t.token_contract)?.name ?? t.token, t.decimals === null ? "Not known" : sumTip(t.amount, "", t.decimals)] : ["Orders to the bridge itself", n(t.count)]) as [string, string]),
}))
/** What crossed of each token since the bridge opened, most transfers first. VARA has had two tokens on Ethereum, both called WVARA: they are never added up. */
function totals(months: BridgeSums["months"]) {
  const sum = new Map<string, { contract: string; token: string; count: number; amount: bigint; decimals: number | null; last: string }>()
  for (const { month, tokens } of months) for (const t of tokens) if (t.token && t.token_contract) {
    const was = sum.get(t.token_contract)
    sum.set(t.token_contract, { contract: t.token_contract, token: t.token, count: (was?.count ?? 0) + t.count, amount: (was?.amount ?? 0n) + BigInt(t.amount), decimals: t.decimals ?? was?.decimals ?? null, last: month })
  }
  const all = [...sum.values()].sort((a, b) => b.count - a.count)
  return all.map((t) => ({ ...t, name: t.token !== "WVARA" ? t.token : all.some((x) => x.token === t.token && x.last > t.last) ? "VARA, old token" : "VARA, new token" }))
}

/** Every transfer from Vara to Ethereum, and which of them still need somebody. */
export function BridgeAllPage() {
  const [params, setParams] = useSearchParams(), go = useNavigate(), asked = params.get("state"), state = STATES.find((s) => s === asked) ?? null
  const [number, setNumber] = useState("")
  const pick = (s: string) => setParams((p) => { if (s) p.set("state", s); else p.delete("state"); return p }, { replace: true, preventScrollReset: true })
  const all = useLive<Bridge>("/bridge?limit=1", 60_000), b = all.data, status = useLive<LiveStatus>("/status").data
  const path = `/bridge?limit=${PAGE}${state ? `&state=${state}` : ""}`, first = useLive<Bridge>(path, 60_000)
  const back = useNavigationType() === "POP", [older, setOlder] = useState(() => (back ? kept : null)), [busy, setBusy] = useState(false)
  const mine = older?.path === path ? older : null, top = first.fresh ? first.data : null
  const items = top ? [...top.items, ...(mine?.items ?? []).filter((t) => !top.items.some((x) => x.nonce === t.nonce))] : [], next = mine ? mine.next : top?.next ?? null
  async function more() {
    if (busy) return
    setBusy(true)
    try { const page = await readLive<Bridge>(`${path}&before=${next}`); setOlder(kept = { path, items: [...(mine?.items ?? top?.items ?? []), ...page.items], next: page.next }) }
    catch (e) { setOlder({ path, items: mine?.items ?? [], next, error: (e as Error).message }) }
    setBusy(false)
  }
  const old = throughOld(useLive<WaitingList>("/waiting?kind=bridge").data?.items ?? [], b?.items.find((t) => !t.replaced)?.contract), stops = stopsOf(old)
  const s = b?.sums.states, at = Number(number), bad = number !== "" && (!/^\d+$/.test(number) || (b !== null && at >= b.total!)) && (b ? `Transfers are numbered 0 to ${n(b.total! - 1)}` : "A transfer is a whole number")

  return (
    <Shell>
      <PageMeta title="Bridge to Ethereum" description="Every transfer from Vara to Ethereum, whether it has arrived, and which ones anyone can finish." canonical="/bridge" />
      <PageHead title={!b || !s ? all.error ? "The bridge could not be read just now." : <Skeleton w="min(100%, 24em)" h={70} />
        : !b.total ? "Nothing has been sent from Vara to Ethereum yet."
        : s.ready ? `${s.ready === 1 ? "One transfer to Ethereum waits" : `${n(s.ready)} transfers to Ethereum wait`} for someone to finish ${s.ready === 1 ? "it" : "them"}.` : s.delivered === b.total ? "Everything sent to Ethereum has arrived." : `${n(b.total! - s.delivered)} of the ${n(b.total!)} things sent to Ethereum ${b.total! - s.delivered === 1 ? "has" : "have"} not arrived yet.`}
        sub={b?.paused || b?.paused_on_ethereum ? pausedSay(b) : s?.ready && !state ? <A to="/bridge?state=ready#transfers">Show them</A> : undefined} />
      <div className="lk-grid">
        <Panel title={<><Logo of="Ethereum" /> Sent to Ethereum each month</>} span={8}>
          {b ? <Columns label="Transfers from Vara to Ethereum each month" h={270} series={[{ name: "VARA" }, { name: "Other tokens and orders", color: "var(--pale)" }]} cols={columns(b.sums.months, new Date(b.read_at).toISOString().slice(0, 7), totals(b.sums.months))} /> : all.error ? <Unavailable what="The bridge" why={all.error} /> : <Skeleton h={310} />}
        </Panel>
        <Panel title="Where they are now" span={4}>
          {s ? <div className="wt-states" role="group" aria-label="Show transfers by where they are">
            {STATES.map((k) => <button key={k} type="button" aria-pressed={state === k} onClick={() => pick(state === k ? "" : k)}><Stands state={k} /><span className="num">{n(s[k])}</span><small>{STANDS[k].then}</small></button>)}
            {old.length > 0 && <p className="px-2.5 pb-2 text-[14px] text-soft">{`${n(things(old))} of those to finish pay out the old VARA token.${stops ? ` ${stops} on the way will stop them for good.` : ""}`}</p>}
          </div> : all.error ? <Unavailable what="Where they are" why={all.error} /> : <Skeleton h={310} />}
        </Panel>
        <Panel title={<>Sent over the <Term word="bridge">bridge</Term> so far</>} about="WVARA represents VARA on Ethereum. The old and current tokens are counted separately.">
          {b ? <div className="lk-figures wt-figures">{totals(b.sums.months).map((t) => { const whole = t.decimals === null ? null : Number(t.amount) / 10 ** t.decimals, sum = t.token === "WVARA" && whole !== null && dollars(whole); return (
            <Figure key={t.contract} name={<><Logo of={t.token} slot /> {t.name}</>} to="#transfers" note={<>{plural(t.count, "transfer")}{sum && <span data-tip={sumTip(t.amount, t.token, t.decimals!)}>, about {sum}</span>}</>}>{whole === null ? "Not known" : <Sum value={t.amount} decimals={t.decimals!} unit={t.token}>{whole < 1 ? figure(t.amount.toString(), t.decimals!) : about(Math.round(whole))}</Sum>}</Figure>) })}
          </div> : all.error ? <Unavailable what="What it carried" why={all.error} /> : <Skeleton h={74} />}
        </Panel>
        <Panel title="Transfers" id="transfers">
          <form className="lk-filters mb-3!" onSubmit={(e) => { e.preventDefault(); if (number && !bad) go(`/bridge/${at}`) }}>
            <Select label="Show" value={state ?? ""} onChange={pick} options={[["", "All transfers"], ...STATES.map((k) => [k, STANDS[k].word] as const)]} />
            <Find digits label="Open transfer" hint={b?.total ? `0 to ${n(b.total - 1)}` : ""} value={number} error={bad} onChange={(v) => setNumber(v.trim())} />
          </form>
          {!top ? first.error ? <Unavailable what="The transfers" why={first.error} /> : <Skeleton h={960} /> : !items.length ? <Zero>transfers here</Zero> : <Table label="Transfers to Ethereum" rows={items} rowKey={(t) => String(t.nonce)} cols={[
            { head: "Carries", cell: (t) => <Link to={`/bridge/${t.nonce}`} data-tip={t.amount !== null && t.decimals !== null ? sumTip(t.amount, t.token ?? "tokens", t.decimals) : undefined}>{t.token && <><Logo of={t.token} slot /> </>}{t.amount !== null && t.decimals === null ? "Amount not known" : carries(t)}</Link>, width: "24%" },
            { head: "From", cell: (t) => <Link to={`/address/${t.from}`} className="font-normal!"><Party id={t.from} /></Link>, wide: true },
            { head: "To, on Ethereum", cell: (t) => (t.receiver ? <Eth id={t.receiver} /> : <span className="text-soft">The bridge itself</span>), wide: true },
            { head: "Now", cell: (t) => <Stands state={t.state} />, width: "17%" },
            { head: "Sent", num: true, cell: (t) => <Ago ts={t.ts} /> },
          ]} />}
          {mine?.error && <Unavailable what="Older transfers" why={mine.error} />}
          {next !== null && top && <div className="mt-4"><Button onClick={() => void more()} aria-disabled={busy}>{busy ? "Reading" : "Older transfers"}</Button></div>}
        </Panel>
      </div>
      {b && <Reading status={status} kinds={["bridge"]} failed={b.ok ? [] : ["bridge"]} block={b.block} at={b.read_at} />}
    </Shell>
  )
}
