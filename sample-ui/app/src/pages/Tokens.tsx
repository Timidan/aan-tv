import { useState } from "react"
import { Link } from "react-router"
import { PageMeta, Shell } from "@/Shell"
import { A, Choice, Figure, Line, Meter, None, PageHead, Panel, Skeleton, Table, Unavailable, type Point } from "@/look"
import { Logo } from "@/components/Logo"
import { Coin } from "@/components/vara"
import { Ago, Change, Moment, Num, Sum } from "@/components/live"
import { Term } from "@/components/Term"
import { PRICE, figure, fmtDay, n, short, sumTip } from "@/lib/data"
import { useLive, type Market, type Token, type Tokens } from "@/lib/live"

const SPANS = [["30", "30 days"], ["90", "90 days"], ["365", "1 year"]] as const, AGO = { 30: "30 days ago", 90: "90 days ago", 365: "a year ago" } as const
const usd = (v: number) => `$${v.toLocaleString("en-US", v < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: v < 100 ? 2 : 0 })}`
const change = (from: number, to: number) => { const p = (to / from - 1) * 100; return Math.abs(p) < .05 ? "the same as" : `${Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0)}% ${p < 0 ? "less" : "more"} than` }
const whole = (raw: string, t: Token) => Number(raw) / 10 ** (t.decimals ?? 0)
const called = (t: Token) => t.symbol ?? t.name ?? short(t.id)
/** What the bridge calls WUSDT on Vara is USDT on Ethereum; WETH and WBTC are called that on both. */
const there = (t: Token) => called(t).replace(/^W(?=USD)/, "")

/** How far back to compare the price, in days. The record has one price a day, at midnight UTC. */
const BACK = [[1, "Since yesterday"], [7, "In 7 days"], [30, "In 30 days"], [90, "In 90 days"], [364, "In a year"]] as const
/** The price of VARA day by day. */
function Price({ m, days }: { m: Market; days: Market["days"] }) {
  const points: Point[] = [...days.map((d) => ({ label: fmtDay(d.date, true), tick: days.length > 100 ? d.date.endsWith("-01") ? fmtDay(d.date).replace(/^1 /, "") : undefined : fmtDay(d.date), v: d.usd, more: d.volume === null ? undefined : [["Traded in the day before", usd(d.volume)] as const] })), { label: "Now", v: m.usd }]
  return <>
    <Line label="Price of one VARA in dollars" name="One VARA" points={points} say={usd} />
    <div className="lk-figures mt-6" data-small>{BACK.map(([back, name]) => { const d = m.days.at(-1 - back); return d && <Figure key={back} name={name}><span className="tk-by"><Change from={d.usd} to={m.usd} was={`on ${fmtDay(d.date, true)}`} say={usd} /></span></Figure> })}</div>
    <div className="lk-figures mt-6">
      <Figure name="All VARA in circulation"><Sum value={m.value} unit="$"><Num>{usd(m.value)}</Num></Sum></Figure>
      <Figure name="Traded in a day"><Sum value={m.volume} unit="$"><Num>{usd(m.volume)}</Num></Sum></Figure>
      <Figure name="Highest ever" note={<Moment ts={m.high.at}>{fmtDay(m.high.at, true)}</Moment>}><Sum value={m.high.usd} unit="$"><Num>{usd(m.high.usd)}</Num></Sum></Figure>
      <Figure name="Lowest ever" note={<Moment ts={m.low.at}>{fmtDay(m.low.at, true)}</Moment>}><Sum value={m.low.usd} unit="$"><Num>{usd(m.low.usd)}</Num></Sum></Figure>
    </div>
  </>
}

/** Beside each token the bridge made on Vara, what its contracts hold for it on Ethereum. */
function Backed({ items }: { items: Token[] }) {
  return <ul className="lk-rows tk-held">{items.map((t) => { const made = whole(t.supply, t), held = whole(t.bridged!.held, t); return <li key={t.id}>
    <Link to={`/programs/${t.id}`}>{t.bridged && t.symbol && <><Logo of={t.symbol} slot /> </>}{called(t)}</Link><Meter value={Math.min(held, made)} of={made} whole="the supply on Vara covered by holdings on Ethereum" /><span className="num">{t.decimals === null ? <None>Not known</None> : <><b data-tip={sumTip(t.bridged!.held, there(t), t.decimals)}>{figure(t.bridged!.held, t.decimals)}</b> of <span data-tip={sumTip(t.supply, t.symbol ?? "", t.decimals)}>{figure(t.supply, t.decimals)}</span></>}</span>
  </li> })}</ul>
}

/** What VARA costs, and every other token on Vara. */
export function TokensPage() {
  const market = useLive<Market>("/market", 60_000), read = useLive<Tokens>("/tokens"), [span, setSpan] = useState<"30" | "90" | "365">("365")
  const m = market.data && { ...market.data, usd: PRICE?.usd ?? market.data.usd } // the one price of the whole site, also at the foot of the page
  const days = m ? m.days.slice(-Number(span)) : [], items = read.data?.items ?? [], brought = items.filter((t) => t.bridged && (t.supply !== "0" || t.bridged.held !== "0")).sort((a, b) => b.senders - a.senders)
  const short0 = brought.map((t) => ({ t, made: whole(t.supply, t), held: whole(t.bridged!.held, t) })).filter((x) => x.t.decimals !== null && x.held < x.made * .99).sort((a, b) => a.held / a.made - b.held / b.made)[0], made = items.filter((t) => !t.bridged && t.supply !== "0")
  return (
    <Shell>
      <PageMeta title="Tokens" description="What VARA costs and where it is traded, what the bridge holds for the tokens it made, and every token on Vara." canonical="/tokens" />
      <PageHead title={m ? <>One <Coin colour named /> VARA costs <Sum value={m.usd} unit="$"><Num>{usd(m.usd)}</Num></Sum>{days[0] && <>, {change(days[0].usd, m.usd)} <span data-tip={fmtDay(days[0].date, true)}>{AGO[span]}</span></>}.</> : market.error ? "The price of VARA could not be read just now." : <Skeleton w="min(100%, 24em)" h={75} />} aside={<Choice label="How far back" value={span} onChange={setSpan} options={SPANS} />} />
      <div className="lk-grid">
        <Panel title="Price of VARA" aside={m && <a className="tk-gecko" href={m.source} target="_blank" rel="noopener">Price data by {["coingecko", "coingecko-dark"].map((f) => <img key={f} src={`/logos/${f}.svg`} width={128} height={28} alt="CoinGecko" />)}</a>}>{m ? <Price m={m} days={days} /> : market.error ? <Unavailable what="The price of VARA" why={market.error} /> : <Skeleton h={390} />}</Panel>
        <Panel title="Where VARA is traded" span={5}>{m ? <ul className="lk-rows tk-places">{m.places.map((p) => <li key={p.name}><span><Logo of={p.name} slot /> {p.name.replace(/ Exchange$/, "")}</span><Meter value={p.volume} most={Math.max(...m.places.map((x) => x.volume))} /><b className="num"><Sum value={p.volume} unit="$"><Num>{usd(p.volume)}</Num></Sum></b></li>)}</ul> : market.error ? <Unavailable what="Where it is traded" /> : <Skeleton h={130} />}</Panel>
        <Panel title={short0 ? <>The bridge holds <span data-tip={sumTip(short0.t.bridged!.held, there(short0.t), short0.t.decimals!)}>{n(short0.held)} {there(short0.t)}</span> for the <span data-tip={sumTip(short0.t.supply, short0.t.symbol ?? "", short0.t.decimals!)}>{n(short0.made)}</span> it made on Vara</> : "What the bridge holds"} span={7} about={<>For a token that comes from Ethereum, the bridge keeps it there and makes one like it on Vara. The bar shows how much of what is on Vara its two contracts hold on Ethereum.</>} aside={read.data && <span className="text-[14px] text-soft">Read <Ago ts={read.data.read_at} /></span>}>
          {read.data ? <Backed items={brought} /> : read.error ? <Unavailable what="What the bridge holds" why={read.error} /> : <Skeleton h={130} />}</Panel>
        <Panel title={read.data ? `${n(made.length)} tokens made on Vara` : "Tokens made on Vara"} id="made" about="Anybody can make a token and give it any name, also the name of another. Go by its address.">
          {read.data ? <Table label="Tokens made on Vara" rows={made} rowKey={(t) => t.id} sort="Messages" top={12} cols={[
            { head: "Token", width: "34%", by: (t) => called(t).toLowerCase(), cell: (t) => <Link to={`/programs/${t.id}`}>{called(t)}<small className="block text-[14px] font-normal text-soft">{t.name && t.name !== t.symbol ? t.name : t.symbol && short(t.id)}</small></Link> },
            { head: "In existence", num: true, wide: true, by: (t) => whole(t.supply, t), cell: (t) => (t.decimals === null ? <None>Not known</None> : <span data-tip={sumTip(t.supply, "", t.decimals)}>{figure(t.supply, t.decimals)}</span>) },
            { head: "Wallets", tip: "Different senders seen in the messages read for this token.", num: true, by: (t) => t.senders, cell: (t) => (t.senders ? n(t.senders) : <None />) },
            { head: "Messages", tip: "Messages to this token program in the period read.", num: true, by: (t) => t.messages, cell: (t) => (t.messages ? n(t.messages) : <None />) },
          ]} /> : read.error ? <Unavailable what="The tokens on Vara" why={read.error} /> : <Skeleton h={420} />}
        </Panel>
      </div>
      {brought.length > 0 && <p className="lk-note mt-4"><Term word="WVARA">WVARA</Term> is VARA in the form of a token. <A to="/bridge">Transfers to Ethereum</A></p>}
    </Shell>
  )
}
