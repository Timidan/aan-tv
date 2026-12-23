import { useState } from "react"
import { Num, Sum } from "@/components/live"
import { headline } from "@/components/vara"
import { Choice, Meter, Panel, Skeleton, Table, Unavailable } from "@/look"
import { dollars, PRICE, sumTip } from "@/lib/data"
import { useLive, type Costs as Fees } from "@/lib/live"
import { Old } from "./panels"
import { costHead, feeText } from "./say"

const what = { send: "Send VARA", collect: "Collect the rewards of a staking pool", vote: "Vote", write: "Write to a program", back: "Back 16 validators", join: "Join a staking pool" }
const TIMES = [["1", "Once"], ["1000", "1,000 times"], ["1000000", "A million times"]] as const

export function Costs() {
  const { data, error } = useLive<Fees>("/costs"), [picked, pick] = useState<typeof TIMES[number][0]>("1"), times = Number(picked)
  if (!data && !error) return <div className="lk-panel" data-span={8}><Skeleton h={400} className="max-md:min-h-[760px]!" /></div>
  const rows = (data?.items ?? []).map(({ key, fee }) => ({ key, raw: BigInt(fee) * BigInt(times), each: Number(fee) / 1e12 })).sort((a, b) => a.each - b.each)
  const send = rows.find((x) => x.key === "send"), most = rows.at(-1)?.each ?? 0, usd = PRICE?.usd
  return (
    <Panel id="costs" span={8} title={send ? <span data-tip={sumTip(send.raw)}>{headline(costHead(send.each * times, times, usd))}</span> : "What things cost"} about="The chain works these out by its own rules. A program can ask for more, because the work it does is paid on top.">
      {!data ? <Unavailable what="The fees" why={error} /> : <>
        <div className="mb-4"><Choice label="How many times" value={picked} options={TIMES} onChange={pick} /></div>
        <Table label="What things cost" rows={rows} rowKey={(x) => x.key} cols={[
          { head: "What", cell: (x) => what[x.key] },
          { head: "VARA", tip: "The fee for the number of times you chose.", width: "35%", wide: true, cell: (x) => <span className="block flex-1"><Meter value={x.each} most={most} width={72}><Sum value={x.raw}><Num>{feeText(x.each * times)}</Num></Sum></Meter></span> },
          ...(usd ? [{ head: "Dollars", wide: true, num: true, cell: (x: typeof rows[number]) => <span data-tip={sumTip(x.raw)}>{x.each * times * usd < .01 ? "under $0.01" : <Num>{dollars(x.each * times)!}</Num>}</span> }] : []),
        ]} />
        <Old of={data} />
      </>}
    </Panel>
  )
}
