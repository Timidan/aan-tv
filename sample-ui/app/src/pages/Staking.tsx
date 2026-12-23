import { useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { Party, learn, nameOf } from "@/components/between"
import { headline } from "@/components/vara"
import { Ago, Num, Sum } from "@/components/live"
import { Term } from "@/components/Term"
import { Makers } from "@/components/Tape"
import { Find, Reading, Select, WaitingRow } from "@/components/waiting/parts"
import { ADDRESS, keeping, sentence } from "@/components/waiting/words"
import { A, Choice, Columns, Copy, Facts, Figure, Meter, PageHead, Panel, Skeleton, Spark, Table, Unavailable, Word, Zero } from "@/look"
import { D, about, dollars, fmtDay, n, plural, sumTip, varaNumber } from "@/lib/data"
import { useLive, type AddressView, type Pools, type ValidatorEra, type Validators, type WaitingList } from "@/lib/live"
import { eras, STATES } from "@/lib/plain"
import { subscan } from "@/lib/vara"
import { Earn, yearly } from "./staking/Earn"
import { PoolList, poolsHead, shareHead, shareRows } from "./staking/Pools"

const HALF_DAY = 43_200_000, SHOWN = 15, BEHIND = "The estimate counts the work of the last 7 days, the VARA behind the validator, and what it keeps for itself."
const chosen = (v: ValidatorEra) => v.points.at(-1) != null, idle = (v: ValidatorEra) => v.silent_eras > 0

const Brings = ({ v, year, mine }: { v: ValidatorEra; year: number | null | undefined; mine: number }) => idle(v) ? <Word tip={STATES["No points"]}>Nothing for {eras(v.silent_eras)}</Word> : !chosen(v) ? <span data-tip="This validator was not selected for the latest half day.">Nothing while not chosen</span> : year == null ? "A share of the rewards" : <span data-tip={`Estimated for one year\n${sumTip(year)}`}><Num>{`${n(year)} VARA`}</Num><small className="block text-[14px] text-soft">{mine > 0 && `${(year / mine * 100).toFixed(1)}%`}</small></span>

/** The heading: how many work, or how the validators of one address do. */
function headOf(v: Validators, back: AddressView["backing"] | undefined) {
  const all = v.items.length
  if (back === null) return "Which validators this address backs has not been read."
  if (back) {
    const bad = back.filter((b) => b.silent_eras > 0).length
    if (!back.length) return "This address is in no staking pool, and stood behind no working validator in the last half day."
    return `This address backs ${plural(back.length, "validator")}. ${!bad ? (back.length === 1 ? "It is working." : "All of them are working.") : bad === back.length ? (bad === 1 ? "It earns it nothing right now." : "None of them earns it anything right now.") : `${bad === 1 ? "One of them earns" : `${bad} of them earn`} it nothing right now.`}`
  }
  const { idle: bad, off, work } = keeping(v.items), were = `${off.length === 1 ? "was" : "were"} not chosen this time`, earn = `${bad.length === 1 ? "earns" : "earn"} the people who back ${bad.length === 1 ? "it" : "them"} nothing`, one = (x: unknown[]) => (x.length === 1 ? "one" : String(x.length))
  return `${work === all ? `All ${all}` : `${work} of ${all}`} validators are working.${!bad.length ? off.length ? ` The other ${one(off)} ${were}.` : "" : !off.length ? ` The other ${one(bad)} ${earn}.` : ` ${bad.length === 1 ? "One" : bad.length} ${earn}, and ${one(off)} ${were}.`}`
}

/** One validator: its work in every half day, and its whole address. */
function Detail({ v, read }: { v: ValidatorEra; read: Validators }) {
  const at = (i: number) => read.era_ts - (read.era - read.eras[i]) * HALF_DAY
  return (
    <div className="wt-under">
      <p>{sentence(v)}</p>
      <Columns label={`Points ${v.name ?? "this validator"} earned in each half day`} h={140} series={[{ name: "Points" }]}
        cols={v.points.map((p, i) => ({ label: `Era ${n(read.eras[i])}, about ${fmtDay(at(i))}`, tick: i % 14 === 0 ? fmtDay(at(i)) : undefined, values: [p ?? 0], more: p === null ? [["Chosen", "no"]] : undefined }))} />
      <p className="wt-line"><span className="num break-all">{v.id}</span><Copy text={v.id} label="Copy the address" /><A to={`/address/${v.id}`}>Its page</A><A to={subscan.account(v.id)}>Subscan</A></p>
    </div>
  )
}

/** Who keeps Vara running, and whether the people who back them are paid. */
export default function StakingPage() {
  const [params, setParams] = useSearchParams(), who = params.get("who"), q = params.get("q") ?? "", show = params.get("show") ?? "", inPools = params.get("of") === "pools" && !who
  const set = (patch: Record<string, string>) => setParams((p) => { for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k); return p }, { replace: true, preventScrollReset: true })
  const read = useLive<Validators>("/validators"), v = read.data?.items.length ? read.data : null, bad = read.error ?? (read.data && !v ? "They have not been read yet." : null), pools = useLive<Pools>(inPools ? "/pools" : null), payouts = useLive<WaitingList>("/waiting?kind=payout"), address = useLive<AddressView>(who ? `/address/${encodeURIComponent(who)}` : null)
  useEffect(() => { if (v) learn(v.items.filter((i) => i.name).map((i) => ({ id: i.id, label: i.name, kind: "wallet" as const }))) }, [v])

  const mine = address.fresh ? address.data : null, rows = useMemo(() => {
    if (!v) return []
    const back = new Set(mine?.backing?.map((b) => b.id)), text = q.trim().toLowerCase()
    return v.items.filter((x) => (!who || back.has(x.id) || x.id === mine?.id) && (!text || (x.name ?? nameOf(x.id).name).toLowerCase().includes(text) || x.id.startsWith(text)) && (!show || (show === "idle") === (idle(x) || !chosen(x))))
  }, [v, mine, who, q, show])
  const most = v ? Math.max(...v.items.map((x) => Number(x.bonded))) : 0, sum = v?.items.reduce((a, x) => a + BigInt(x.bonded), 0n) ?? 0n
  const own = who && mine && v?.items.some((x) => x.id === mine.id), lost = payouts.data?.items ?? [], checked = v?.payouts && v.payouts.to_era - v.payouts.from_era + 1, roi = D.chain?.supply?.roi_pct
  const [stake, setStake] = useState(100_000), year = useMemo(() => { const by = v && yearly(v, roi); return new Map(v?.items.map((x) => [x.id, by!.get(x.id)!(stake)])) }, [v, roi, stake])

  return (
    <Shell>
      <PageMeta title="Staking" description="The validators that keep Vara running, how much VARA stands behind each, and whether the people who back them are paid." canonical="/staking" />
      <PageHead title={inPools ? pools.data ? poolsHead(pools.data.items) : pools.error ? "The staking pools could not be read just now." : <Skeleton w="min(100%, 24em)" h={75} /> : who && address.error ? "This address could not be read." : v && !(who && !mine) ? own && !mine.backing?.length ? "This is the address of a validator." : who && !mine!.backing?.length && (mine!.share || !mine!.share_read) ? mine!.share ? <span data-tip={mine!.share.staked !== "0" ? sumTip(mine!.share.staked) : undefined}>{headline(shareHead(mine!.share, read.data?.read_at ?? 0))}</span> : "Whether this address is in a staking pool could not be read just now." : headOf(v, who ? mine!.backing : undefined) : bad ? "The validators could not be read just now." : <Skeleton w="min(100%, 24em)" h={75} />} />
      <div className="lk-filters" role="search" aria-label="Find a validator or a pool">
        <Choice label="What to list" value={inPools ? "pools" : "validators"} options={[["validators", "Validators"], ["pools", "Pools"]]} onChange={(x) => set({ of: x === "pools" ? x : "", who: "", q: "", show: "" })} />
        <Find label="Find" hint={`${inPools ? "a pool" : "a validator"}, or paste your own address`} value={who ?? q} onChange={(text) => set(ADDRESS.test(text.trim()) ? { who: text.trim(), q: "", of: "" } : { who: "", q: text })} />
        <Select label="Show" value={show} onChange={(x) => set({ show: x })} options={inPools ? [["", "All pools"], ["working", "With a working validator"], ["idle", "Earning nothing"]] : [["", "All validators"], ["working", "Working"], ["idle", "Not working"]]} />
      </div>
      {inPools ? <div className="lk-grid"><PoolList read={pools.data} error={pools.error} q={q} show={show} /></div> : <div className="lk-grid">
        {who && mine?.share && <Panel title="Its staking pool"><div className="ms-facts"><Facts rows={shareRows(mine.share, read.data?.read_at ?? 0)} /></div></Panel>}
        {!who && <Panel title="All validators together">
          {!v ? bad ? <Unavailable what="The validators" why={bad} /> : <Skeleton h={95} className="max-md:min-h-[187px]" /> : <div className="lk-figures wt-figures">
            <Figure name={<Term word="validator">Working</Term>}>{n(keeping(v.items).work)}<i>of {n(v.items.length)}</i></Figure>
            <Figure name={<Term word="stake">VARA staked</Term>} note={<span data-tip={sumTip(sum)}>{dollars(Number(sum) / 1e12)}</span>}><Sum value={sum} /></Figure>
            {roi != null && <Figure name="Staking pays, a year" about="The average over all validators, as the chain reports it.">{`${roi}%`}</Figure>}
            <Figure name="Rewards not collected" to={lost.length ? "#payouts" : undefined} note={checked && payouts.data && !payouts.data.unread.length ? `last ${eras(checked)}` : undefined}>{payouts.data && !payouts.data.unread.length ? lost.length ? n(lost.length) : "None" : payouts.error || payouts.data ? "Not read" : <Skeleton w={80} h={30} />}</Figure>
          </div>}
        </Panel>}
        {!who && !q && !show && <Makers since={v?.era_ts ?? null} />}
        {!who && !q && !show && (v || !bad) && <Panel title="Not working">
          {!v ? <Skeleton h={103} className="max-md:min-h-[209px]" /> : !v.items.some(idle) ? <Zero>of {n(v.items.length)} validators</Zero> : <ul className="lk-rows">{v.items.filter(idle).sort((a, b) => b.silent_eras - a.silent_eras).map((x) => <li key={x.id} className="max-md:grid-cols-1!"><Link to={`/address/${x.id}`}><Party id={x.id} /></Link><span className="md:text-right">{plural(x.backers, "backer")} with <span data-tip={sumTip(x.bonded)}>{headline(`${about(varaNumber(x.bonded))} VARA`)}</span> earn nothing<small className="block text-[14px] text-soft">no work for {eras(x.silent_eras)}</small></span></li>)}</ul>}
        </Panel>}
        {roi != null && !(who && mine && !mine.backing?.length) && <Panel title="What staking would pay" about={BEHIND}><Earn mine={stake} setMine={setStake} roi={roi} /></Panel>}
        {!(who && mine?.share && !mine.backing?.length && !own) && <Panel title={who ? "Validators this address backs" : "Validators"} id="validators" aside={v && <span className="text-[14px] text-soft">Last {eras(v.eras.length)}</span>}>
          {!v ? bad ? <Unavailable what="The validators" why={bad} /> : <Skeleton h={600} />
            : who && !mine ? address.error ? <Unavailable what="This address" why={address.error} /> : <Skeleton h={160} />
            : !rows.length ? <Zero>{who ? "validators backed by this address" : "validators by that name"}</Zero>
            : <Table label="Validators" rows={rows} rowKey={(x) => x.id} sort="You would get" top={who || q || show ? undefined : SHOWN} open={(x) => <Detail v={x} read={v} />} cols={[
              { head: "Validator", width: "28%", cell: (x) => <Party id={x.id} />, by: (x) => (x.name ?? "~").toLowerCase() },
              { head: "Work done", tip: "Points earned in successive groups of half days. A validator earns no points when it is not chosen.", width: "13%", wide: true, cell: (x) => <Spark label="Points earned" values={thirds(x.points)} /> },
              { head: "VARA behind it", tip: "The validator’s own stake plus the stake of its backers.", width: "22%", wide: true, by: (x) => varaNumber(x.bonded), cell: (x) => <Meter value={Number(x.bonded)} most={most} width={104}><Sum value={x.bonded} /></Meter> },
              { head: "Backers", width: "10%", num: true, by: (x) => x.backers, cell: (x) => n(x.backers) },
              { head: "It keeps", tip: "The share of rewards the validator keeps before sharing the rest with its backers.", width: "10%", num: true, by: (x) => x.commission ?? -1, cell: (x) => (x.commission === null ? "Not read" : `${x.commission}%`) },
              { head: "You would get", tip: "Estimated rewards for one year at the stake you entered, after the validator takes its share.", num: true, wide: true, width: "17%", by: (x) => (idle(x) ? -x.silent_eras : year.get(x.id) ?? 0), cell: (x) => <Brings v={x} year={year.get(x.id)} mine={stake} /> },
            ]} />}
        </Panel>}
        {(lost.length > 0 || (!who && (payouts.error || !!payouts.data?.unread.length))) && <Panel title="Rewards nobody has collected" id="payouts">
          {payouts.error && !payouts.data ? <Unavailable what="Whether every reward was collected" why={payouts.error} /> : !payouts.data ? <Skeleton h={24} />
            : lost.length ? <div className="lk-tickets">{lost.map((w) => <WaitingRow key={w.key} w={w} now={payouts.data!.read_at} />)}</div>
            : <Unavailable what="Whether every reward was collected" />}
        </Panel>}
      </div>}
      {inPools ? pools.data && <p className="lk-note mt-3">Read <Ago ts={pools.data.read_at} />, at <A to={`/chain?block=${pools.data.block}`}>block {n(pools.data.block)}</A>.{!pools.data.ok && " The newest try failed."}</p> : v && <Reading kinds={["validator"]} failed={v.ok ? [] : ["validator"]} block={v.block} at={v.read_at} />}
      {payouts.data && payouts.data.failed.length > 0 && <Reading kinds={["payout"]} failed={payouts.data.failed} block={payouts.data.block} at={payouts.data.read_at} />}
      {who && <p className="mt-3 text-[15px]"><Link className="lk-link" to={`/address/${encodeURIComponent(who)}`}>Everything about this address</Link></p>}
    </Shell>
  )
}

/** The work of a validator in thirty bars at most. */
function thirds(points: (number | null)[]) {
  const size = Math.ceil(points.length / 30)
  return Array.from({ length: Math.ceil(points.length / size) }, (_, i) => points.slice(i * size, i * size + size).reduce<number>((a, p) => a + (p ?? 0), 0))
}
