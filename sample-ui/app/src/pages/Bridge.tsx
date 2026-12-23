import type { ReactNode } from "react"
import { Link, useParams } from "react-router"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { Logo } from "@/components/Logo"
import { Party } from "@/components/between"
import { Term } from "@/components/Term"
import { Eth, Reading, carries, pausedSay } from "@/components/waiting/parts"
import { span } from "@/components/waiting/words"
import { Button, Copy, Facts, Fold, PageHead, Panel, Skeleton, Unavailable } from "@/look"
import { fmtMoment, momentTip, n, dollars, sumTip } from "@/lib/data"
import { useLive, type BridgeOne, type BridgePage as Bridge } from "@/lib/live"

/** A token amount in whole units, every digit kept. */
function units(raw: string, decimals: number) {
  const v = BigInt(raw), base = 10n ** BigInt(decimals), part = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "")
  return `${(v / base).toLocaleString("en-US")}${part ? `.${part}` : ""}`
}
const Block = ({ at, ts }: { at: number; ts?: number }) => <Link data-tip={ts == null ? undefined : momentTip(ts)} className="lk-link" to={`/chain?block=${at}`}>block {n(at)}</Link>
const EthWhole = ({ id, what }: { id: string; what: string }) => <span className="wt-line"><Eth id={id} whole /><Copy text={id} label={`Copy ${what}`} /></span>

/** The three things that have to happen, in order. */
function Steps({ t, proven }: { t: BridgeOne; proven: number | null }) {
  const proof = t.root_block !== null || t.state === "ready" || t.state === "delivered", there = t.state === "delivered"
  const rows: [string, ReactNode, boolean][] = [
    ["It left Vara", <>{fmtMoment(t.ts, true)}, in <Block at={t.block} ts={t.ts} /></>, true],
    [proof ? "Ethereum has its proof" : "Ethereum needs its proof", proof ? t.root_block !== null ? <>It covers Vara up to <Block at={t.root_block} /></> : "The proof reached the bridge there" : <>A <Term word="relay">relay</Term> has to carry it over{proven !== null && <>. The newest covers up to <Block at={proven} /></>}</>, proof],
    [there ? t.amount === null ? "It was carried out" : "The receiver was paid" : t.state === "ready" && t.reading.ok ? "Anyone can finish it" : "It is finished on Ethereum", there ? t.final ? "This can no longer be undone. When it happened is not recorded" : "Its block on Ethereum can still be undone" : t.state === "ready" ? "One transaction on Ethereum, sent by anybody" : t.state === "needs_root" ? "One transaction on Ethereum, after the proof" : "A test of this step does not go through", there],
  ]
  const now = rows.findIndex(([, , done]) => !done)
  return <ol className="wt-steps">{rows.map(([name, more, done], i) => <li key={name} data-done={done || undefined} aria-current={i === now ? "step" : undefined}><i aria-hidden>{done ? "✓" : i + 1}</i><b>{name}</b><span>{more}.</span></li>)}</ol>
}

/** What to send to finish it. */
function Finish({ t }: { t: BridgeOne }) {
  if (!t.delivery) return <p className="wt-prose">What to send is not shown, because {t.reading.ok ? "it was last tested over an hour ago" : "the last try to read the bridge failed"}. It comes back with the next reading that works.</p>
  return <>
    <ol className="wt-steps wt-how">
      <li><i aria-hidden>1</i><b>In an Ethereum wallet, start a transaction to this address, with 0&nbsp;ETH</b><span><EthWhole id={t.delivery.to} what="the address" /></span></li>
      <li><i aria-hidden>2</i><b>Paste this code as its data</b><span className="wt-line"><Copy text={t.delivery.data} label="Copy the code" /><span>Wallets call the field “data” or “hex data”. Some show it only after it is switched on in their settings.</span></span></li>
      <li><i aria-hidden>3</i><b>Read the fee, and confirm</b><span>The wallet shows Ethereum’s fee before you confirm. The sender pays it. {t.amount === null ? "The order is carried out" : "The tokens go to the receiver"} whoever sends it.</span></li>
    </ol>
    <p className="wt-prose mt-4">AAN-TV sends nothing and connects to no wallet. A test of exactly this transaction passed on {fmtMoment(t.delivery.simulated_at)}.{t.replaced && t.token === "WVARA" && " It goes to the contract the bridge used before, and the WVARA that contract pays out is not the WVARA the bridge takes today."}</p>
  </>
}

/** One transfer: where the money is now, and who can move it on. */
export default function BridgePage() {
  const { nonce = "" } = useParams(), one = useLive<BridgeOne>(`/bridge/${encodeURIComponent(nonce)}`, 60_000), t = one.fresh ? one.data : null
  const bridge = useLive<Bridge>("/bridge?limit=1", 60_000).data, never = bridge && !(Number(nonce) < bridge.total!), moves = t?.amount != null && t.decimals != null
  // the chain can also send its bridge an order, and then the note says which
  const order = !t || moves ? null : /^(An order to pause (?:the contract that|a contract).*), (0x[0-9a-f]{40})$/.exec(t.note ?? "")
  const what = t && (moves ? carries(t) : t.amount !== null ? "A transfer" : order ? order[1] : "A message that carries no tokens"), name = `${t && !moves ? "Message" : "Transfer"} ${/^\d+$/.test(nonce) ? n(Number(nonce)) : nonce}`
  const title = !t ? never ? "Vara has not sent a transfer with this number." : one.error ? "This transfer could not be read just now." : <Skeleton w="min(100%, 24em)" h={36} />
    : t.state === "delivered" ? <>{moves ? "arrived on Ethereum" : "reached Ethereum"}.{!t.final && " Its block there can still be undone."}</>
    : <>left Vara <span data-tip={momentTip(t.ts)}>{span(t.reading.read_at - t.ts)} ago</span>. {t.state === "ready" ? t.reading.ok ? "Anyone can finish it now." : `Anyone could finish it when it was last read, on ${fmtMoment(t.reading.read_at)}.` : t.state === "needs_root" ? "It waits for proof on Ethereum." : "It cannot arrive yet."}</>
  const sum = t?.token === "WVARA" && moves ? dollars(Number(t.amount) / 10 ** t.decimals!) : null

  return (
    <Shell>
      <PageMeta title={`${name}, bridge to Ethereum`} canonical={`/bridge/${nonce}`} />
      <Crumb items={[["AAN-TV", "/"], ["Bridge", "/bridge"], name]} />
      <PageHead title={t ? <><span data-tip={moves ? sumTip(t.amount!, t.token ?? "tokens", t.decimals!) : undefined}>{moves && t.token === "WVARA" ? <>{what!.split("WVARA")[0]}<Term word="WVARA">WVARA</Term></> : what}</span> {title}</> : title} sub={never ? <>The newest is <Link className="lk-link" to={`/bridge/${bridge.total! - 1}`}>{n(bridge.total! - 1)}</Link>.</> : undefined} />
      {!t ? never ? <Button to="/bridge">See every transfer</Button> : one.error ? <Unavailable what="The bridge" why={one.error} /> : <div className="lk-grid"><Panel title="Where it is" span={6}><Skeleton h={210} /></Panel><Panel title="The transfer" span={6}><Skeleton h={210} /></Panel></div> : <>
        <div className="lk-grid">
          <Panel title="Where it is" span={6}><Steps t={t} proven={t.replaced ? null : bridge?.eth_root_block ?? null} /></Panel>
          <Panel title={moves ? "The transfer" : "The message"} span={6} id="transfer">
            <Facts rows={[
              moves && ["Amount", <>{t.token && <><Logo of={t.token} /> </>}{units(t.amount!, t.decimals!)} {t.token ?? "of a token the bridge does not list"}{sum && <span className="text-soft" data-tip={sumTip(t.amount!, "WVARA", t.decimals!)}>, about {sum}</span>}</>],
              ["From", <Link className="lk-link" key="from" to={`/address/${t.from}`}><Party id={t.from} /></Link>],
              !!t.receiver && ["To, on Ethereum", <Eth key="to" id={t.receiver!} />],
              order && ["Contract to pause", <Eth key="pause" id={order[2]} />],
            ]} />
            {(order || t.note || t.replaced || bridge?.paused || bridge?.paused_on_ethereum) && <div className="wt-under mt-4 text-[15px]">
              {order && t.state !== "delivered" && <p>Once this order is carried out, transfers that need that contract can no longer arrive.</p>}
              {t.note && !order && <p>{t.note}.</p>}
              {t.replaced && <p>This used the old bridge contract. Vara has replaced it, but it still responds.</p>}
              {bridge && pausedSay(bridge) && <p>{pausedSay(bridge)}</p>}
            </div>}
          </Panel>
          {t.state === "ready" && <Panel title="How to finish it" id="finish"><Finish t={t} /></Panel>}
        </div>
        <div className="mt-4"><Fold summary="Whole addresses and numbers"><Facts rows={[
          ["Sent by", <span key="from" className="wt-line"><Link className="lk-link" to={`/address/${t.from}`}>{t.from}</Link><Copy text={t.from} label="Copy the sender" /></span>],
          !!t.receiver && ["Receiver on Ethereum", <EthWhole key="r" id={t.receiver} what="the receiver" />],
          !!t.token_contract && ["Token contract", <EthWhole key="t" id={t.token_contract} what="the token contract" />],
          order && ["Contract to pause", <EthWhole key="p" id={order[2]} what="the contract" />],
          ["Bridge contract", <EthWhole key="c" id={t.contract} what="the bridge contract" />],
          ["Addressed to", <EthWhole key="d" id={t.destination} what="the address" />],
          ["Message hash", <span key="h" className="wt-line"><span>{t.hash}</span><Copy text={t.hash} label="Copy the hash" /></span>],
          ["Number", String(t.nonce)],
          !!t.delivery && ["Code that finishes it", <div key="data" tabIndex={0} role="region" aria-label="Code that finishes it" className="lk-code">{t.delivery.data}</div>],
        ]} /></Fold></div>
        <Reading kinds={["bridge"]} failed={t.reading.ok ? [] : ["bridge"]} block={t.reading.block} at={t.reading.read_at} />
      </>}
    </Shell>
  )
}
