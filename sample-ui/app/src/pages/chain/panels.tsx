import { Party } from "@/components/between"
import { Coin, headline } from "@/components/vara"
import { Ago, Sum } from "@/components/live"
import { Term } from "@/components/Term"
import { A, Columns, Figure, Fold, Panel, Table, Word } from "@/look"
import { about, dollars, fmtMoment, fmtMonth, momentTip, sumTip, plural, varaNumber } from "@/lib/data"
import { useLive, type Release, type Surfaces } from "@/lib/live"
import { Got, Old } from "../network/panels"
import { Link } from "react-router"

const month = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
const DAY = 86_400_000

/** What the release schedules on the chain still hold back, and how much of it comes free in each month. */
export function Locked({ issued }: { issued: string | null }) {
  const read = useLive<Release>("/release"), sum = read.data && varaNumber(read.data.locked), end = read.data?.items.reduce((a, x) => Math.max(a, x.until_ts), 0)
  return (
    <Panel id="locked" title={sum === null ? "VARA that is still locked" : !sum ? "No VARA is held back any more" : <>About <span data-tip={sumTip(read.data!.locked)}>{headline(`${about(sum)} VARA`)}</span> is still <Term word="locked">locked</Term>. The last of it comes free around <span data-tip={end ? `Estimate\n${momentTip(end)}` : undefined}>{month(end!)} (estimate)</span>.</>}
      aside={sum ? <span className="text-[14px] text-soft">What comes free each month, in million VARA</span> : undefined}>
      <Got read={read} what="How much VARA is still locked" tall="min-h-[390px] max-md:min-h-[470px]">{(r) => {
        if (!r.items.length) return <Old of={r} />
        const cols = r.months.map(({ month: m, amount }, i) => { const ts = Date.parse(`${m}-01T00:00Z`); return { label: month(ts), tick: fmtMonth(ts).replace(/ \d+$/, (y) => (!i || m.endsWith("-01") ? y : "")), values: [varaNumber(amount) / 1e6], more: [["Amount", <Sum value={amount} key="amount">{sumTip(amount, "")}</Sum>]] as const, partial: i ? undefined : "what is left of it" } })
        const next = r.months[1] ?? r.months[0]!, days = r.months[1] ? (Date.UTC(+next.month.slice(0, 4), +next.month.slice(5)) - Date.parse(`${next.month}-01T00:00Z`)) / DAY : 1, daily = varaNumber(next.amount) / days
        return <>
          <Columns label="VARA that comes free each month, in millions" h={220} series={[{ name: "Million VARA" }]} cols={cols} part="The rest of this month" />
          <div className="lk-figures mt-6">
            {issued && varaNumber(issued) > 0 && <Figure name="Share of all VARA" about={<>This share of all VARA is still locked.<br />{sumTip(r.locked, "")} of {sumTip(issued, "")} VARA</>}>{`${(sum! / varaNumber(issued) * 100).toFixed(1)}%`}</Figure>}
            {r.months[1] && <Figure name="VARA unlocked per day" about={<>This is the daily average for next month.<br />{sumTip(daily)}</>} note={dollars(daily) && `about ${dollars(daily)}`}>{`${about(daily)} VARA`}</Figure>}
            <Figure name="Belongs to" about="Each wallet with locked VARA counts once.">{plural(r.items.length, "wallet")}</Figure>
          </div>
          <div className="mt-5"><Fold summary="Whose it is, and until when"><Table label="Wallets with locked VARA" rows={r.items} rowKey={(x) => x.id} top={10} every="wallets" cols={[
            { head: "Wallet", cell: (x) => <Link to={`/address/${x.id}`} className="min-w-0"><Party id={x.id} /></Link> },
            { head: "Still locked", num: true, by: (x) => varaNumber(x.locked), cell: (x) => <Sum value={x.locked}>about {about(varaNumber(x.locked))}</Sum> },
            { head: "Until about", tip: "When the last of this wallet’s locked VARA is expected to come free.", num: true, by: (x) => x.until_ts, cell: (x) => <span data-tip={`Estimate\n${momentTip(x.until_ts)}`}>{month(x.until_ts)}</span> },
          ]} /></Fold></div>
          <Old of={r} />
        </>
      }}</Got>
    </Panel>
  )
}

/** The public services that wallets, apps and other sites on Vara depend on, each asked every quarter of an hour. */
export function Services() {
  const read = useLive<Surfaces>("/surfaces", 60_000), items = read.data?.items, out = items?.filter((x) => !x.ok).length
  return (
    <Panel id="services" aside={read.data && <span className="text-[14px] text-soft">Checked <Ago ts={read.data.read_at} /></span>} title={!items ? "Vara's public services" : out ? `${out} of Vara's ${items.length} public services ${out === 1 ? "has" : "have"} a problem` : `Vara's ${items.length} public services all answer`}>
      <Got read={read} what="Whether the public services answer" rows={6}>{(r) => (
        <ul className="lk-rows" data-two>{r.items.map((x) => <li key={x.key}>
          <span><A to={x.url}>{["rpc", "archive", "explorer"].includes(x.key) && <><Coin named /> </>}{x.name}</A>{x.ok && <small className="block text-[14px] text-soft">{x.detail}</small>}</span>
          {(out || x.since !== null) && <small>{x.ok ? <span data-tip={`Last checked\n${momentTip(x.checked_at)}`}>Answers</span> : <Word tone="failed" tip={`Last checked\n${momentTip(x.checked_at)}`}>{x.detail}</Word>}{x.since !== null && ` since ${fmtMoment(x.since)}`}</small>}
        </li>)}</ul>)}</Got>
    </Panel>
  )
}
