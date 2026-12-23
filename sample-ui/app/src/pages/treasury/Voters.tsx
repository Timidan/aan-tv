import { useState } from "react"
import { Sum } from "@/components/live"
import { fmtMoment, plural } from "@/lib/data"
import { useLive, type Voter, type Voters } from "@/lib/live"
import { Facts, Meter, NotRead, Panel, Skeleton, Table, Unavailable } from "@/look"
import { Who } from "./parts"
import { ownersOf, together, votersHead, type Owner } from "./say"

const weight = (raw: bigint | string) => <Sum value={raw} unit="votes" />
const voted = ({ yes, no, items }: Owner) => {
  if (!yes && !no) return items.some((v) => v.abstain !== "0") ? "Abstained" : "Too little to count"
  if (yes && no) return items.length > 1 ? "Both" : "Split"
  return items.length === 1 && BigInt(items[0].abstain) ? "Split" : yes ? "Yes" : "No"
}
const share = (part: bigint, total: bigint) => {
  const x = total ? Number(part) / Number(total) * 100 : 0
  return part && x < .1 ? "under 0.1%" : part < total && x > 99.9 ? "over 99.9%" : `${+x.toFixed(1)}%`
}
const days = (v: Voter) => v.lock_ms / 86_400_000
function locked(items: Voter[]) {
  const times = items.map(days), low = Math.min(...times), high = Math.max(...times)
  return !high ? "No lock" : low === high ? plural(high, "day") : `${low} to ${high} days`
}

function Bar({ owners, total, yes, no }: { owners: Owner[]; total: bigint; yes: bigint; no: bigint }) {
  const [held, hold] = useState(-1), [over, point] = useState(-1), at = over < 0 ? held : over
  // slivers and the gaps between them would make the smallest look large, so what is under a hundredth stands together
  const small = owners.findIndex((o) => o.weight * 100n < total), pieces = small < 0 || small === owners.length - 1 ? owners : [...owners.slice(0, small), together("", owners.slice(small).flatMap((o) => o.items))]
  const picked = pieces[at], last = pieces.length - 1
  const key = (e: React.KeyboardEvent) => {
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? (at < 0 ? last : at - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null
    if (e.key === "Escape") { point(-1); hold(-1) }
    if (to === null) return
    e.preventDefault(); point(-1); hold(Math.max(0, Math.min(last, to)))
  }
  return <>
    <div className="ch-key"><span><i className="[--c:var(--series-1)]" />Yes <b>{share(yes, total)}</b></span><span><i className="[--c:var(--pale)]" />No <b>{share(no, total)}</b></span></div>
    <div className="tr-voters" role="group" tabIndex={0} aria-label="Share of the votes. Arrow keys step through the wallets." onKeyDown={key} onPointerLeave={() => point(-1)}>
      {pieces.map((o, i) => <i key={o.id} data-on={i === at || undefined} data-none={!o.weight || undefined} style={{ flexGrow: Number(o.weight) / Number(total) * 100 }} onPointerEnter={() => point(i)} onClick={() => hold(i)}>
        <b style={{ width: `${o.weight ? Number(o.yes) / Number(o.weight) * 100 : 0}%` }} />
      </i>)}
    </div>
    <p className="min-h-6" aria-live="polite">{picked && <>{picked.id ? <Who id={picked.id} /> : plural(picked.items.length, "smaller wallet")} · {voted(picked)} · {share(picked.weight, total)}</>}</p>
  </>
}

function wallet({ id, items }: Owner) {
  const numbered = items.filter((v) => v.of)
  if (!numbered.length) return <Who id={id} />
  return <>{numbered.length < items.length ? <><Who id={id} /> and {plural(numbered.length, "numbered account")}</> : <>{plural(numbered.length, "numbered account")} of <Who id={id} /></>}{numbered[0].of?.shared && <small className="block text-[14px] text-soft">shared wallet</small>}</>
}

function details(o: Owner) {
  const [{ of, lock, handed }] = o.items
  if (o.items.length === 1 && !of) return <Facts rows={[
    ["Votes", o.yes && o.no ? <>{weight(o.yes)} for, {weight(o.no)} against</> : weight(o.weight)],
    ["Each VARA counts", lock ? plural(lock, "time") : "a tenth, without a lock"],
    handed !== "0" && ["Votes handed to it", weight(handed)],
  ]} />
  return <ul className="tr-steps">{[...o.items].sort((a, b) => (a.of?.number ?? -1) - (b.of?.number ?? -1)).map((v) => <li key={v.id}><span>{v.of ? `No. ${v.of.number}` : "Owner"} <Who id={v.id} /></span><span><Sum value={v.amount} /><small>{[!!o.yes && !!o.no && voted(together(v.id, [v])), locked([v])].filter(Boolean).join(" · ")}{v.handed !== "0" && <> · {weight(v.handed)} handed to it</>}</small></span></li>)}</ul>
}

export function WhoVoted({ index, ended, nobody }: { index: number; ended: boolean; nobody: boolean }) {
  const { data, loading, error, status } = useLive<Voters>(`/votes/${index}/voters`, ended ? undefined : 120_000)
  if (loading || !data || status === 503) return <Panel id="voters" title="Who voted">{loading ? !nobody && <Skeleton h={620} className="max-md:min-h-[1460px] max-[24rem]:min-h-[1760px]" /> : status === 503 ? <NotRead what="The list of voters has not been read yet." /> : <Unavailable what="Who voted" why={error} />}</Panel>
  const owners = ownersOf(data.items), yes = BigInt(data.yes), no = BigInt(data.no), total = yes + no
  return <Panel id="voters" title={data.adds_up ? votersHead({ owners, ended, settled: data.settled }) : "Who voted"} about="VARA counts more the longer its owner agrees to lock it: from a tenth without a lock to six times. The lock starts when the vote ends, and only for the side that won. A wallet can also vote through numbered accounts, whose addresses are made from its own.">
    {total > 0n && <Bar owners={owners} total={total} yes={yes} no={no} />}
    {!!owners.length && <Table label="Who voted" rows={owners} rowKey={(o) => o.id} top={10} open={details} sort="Share of the votes" cols={[
      { head: "Wallet", width: "33%", cell: wallet },
      { head: "Voted", by: voted, cell: voted },
      { head: "VARA", tip: "The amount used to vote before counting locks or votes handed to this wallet.", num: true, by: (o) => Number(o.amount), cell: (o) => <Sum value={o.amount} /> },
      { head: "Lock", tip: "How long the winning side keeps its VARA locked after the vote.", wide: true, by: (o) => Math.max(...o.items.map(days)), cell: (o) => locked(o.items) },
      { head: "Share of the votes", tip: "Votes for and against, counting locks and votes handed to the wallet.", width: "25%", wide: true, by: (o) => Number(o.weight), cell: (o) => <Meter value={Number(o.weight)} of={Number(total)} whole="the votes for and against">{share(o.weight, total)}</Meter> },
    ]} />}
    {!data.settled && <p className="lk-note mt-4">Who is behind the largest wallets is still being looked up.</p>}
    {!data.adds_up && <p className="lk-note mt-4">These wallets do not add up to what the chain counted.</p>}
    {(!data.ok || error) && <p className="lk-note mt-4">The last try to read this again failed. These figures are from {fmtMoment(data.read_at)}.</p>}
  </Panel>
}
