import { useEffect, useMemo } from "react"
import { PageMeta, Shell } from "@/Shell"
import { learn } from "@/components/between"
import { OverTime, everyName } from "@/components/over-time"
import { LONG, SpanChoice, useSpan } from "@/components/span"
import { Makers } from "@/components/Tape"
import { Figure, PageHead, Panel, Skeleton } from "@/look"
import { n } from "@/lib/data"
import { readOf, useLive, useTogether, type Deeds, type LiveProgram, type LiveStatus, type Page, type Pairs, type Validators, type WaitingList } from "@/lib/live"
import { Costs } from "./network/Costs"
import { beforeSay, whoHead } from "./network/say"
import { USED, inUse, uses } from "./programs/used"
import { Crossed, Did, Everybody, Failed, Got, Keepers, Latest, Programs, Season, Votes, Waits } from "./network/panels"

const UPKEEP = "ethereum_blocks"

/** The whole of Vara on one page: who used it, what they did, what failed, who keeps it running and what is being decided. */
export function NetworkPage() {
  const [picked, setSpan] = useSpan(), askedDeeds = useLive<Deeds>(`/deeds?days=${picked}`, 60_000), askedPairs = useLive<Pairs>(`/pairs?days=${picked}`, 60_000)
  const [{ span, deeds, pairs }, busy] = useTogether({ span: picked, deeds: askedDeeds, pairs: askedPairs }, askedDeeds.fresh && askedPairs.fresh), long = LONG[span], when = `in the last ${long}`
  const status = useLive<LiveStatus>("/status", 60_000).data
  const waiting = useLive<WaitingList>("/waiting", 60_000), validators = useLive<Validators>("/validators"), now = status?.head_ts ?? waiting.data?.read_at ?? 0
  const d = deeds.data, p = pairs.data
  useEffect(() => { if (p) learn(p.parties) }, [p])
  const held = useLive<Page<LiveProgram>>(USED, 60_000), used = useMemo(() => inUse(p && uses(p), held.data?.items), [p, held.data])
  const top = useMemo(() => p?.parties.reduce<{ id: string; sent: number } | null>((a, x) => (x.sent > (a?.sent ?? 0) ? x : a), null), [p]), relay = !!d?.deeds.find((x) => x.key === UPKEEP)?.from.some((x) => x.id === top?.id)
  const got = d ? readOf(d) : null, title = got === "none" ? whoHead({ state: "unread" }) : d && p ? whoHead({ state: "read", total: d.total, senders: p.sender_count, top: top?.sent ?? 0, relay, when }) : whoHead({ state: deeds.error || pairs.error ? "failed" : "loading" })
  const bad = d?.deeds.reduce((a, x) => a + x.failed + x.not_run, 0) ?? 0, crossed = d?.deeds.find((x) => x.key === "to_ethereum")

  return (
    <Shell>
      <PageMeta title="Vara Network" description="Who uses the Vara network, what they did, what failed, who keeps it running, what is being decided and what is waiting, read from the chain." canonical="/network" />
      <PageHead title={title ?? <Skeleton w="min(100%, 24em)" h={75} className="max-md:min-h-[115px]!" />} sub={got === "some" ? "Only a part of this time has been read so far." : got === "all" && d?.before ? beforeSay(d.total, d.before.total, long) : undefined}
        aside={<SpanChoice value={picked} onChange={setSpan} />} />
      <div className="lk-grid" aria-busy={busy}>
        <Panel title={everyName(d, Number(span))} span={8}>
          <Got read={deeds} what="The messages of this time" tall="min-h-[390px] max-md:min-h-[510px]">{(x) => <>
            <OverTime read={x} upkeep />
            <div className="lk-figures mt-6">
              <Figure name="Programs used" to="/programs">{used ? n(used.length) : pairs.error || held.error ? "Not read" : "…"}</Figure>
              <Figure name="Failed messages" to="#failed">{n(bad)}<i>of {n(d!.total)}</i></Figure>
              <Figure name="Transfers to Ethereum" to="/bridge">{n(crossed ? crossed.count - crossed.failed - crossed.not_run : 0)}</Figure>
              <Figure name="New block every" to="/chain">{status?.block_ms ? <span data-tip={`${(status.block_ms / 1000).toFixed(3)} seconds on average over the last day`}>{(status.block_ms / 1000).toFixed(2)} s</span> : "…"}</Figure>
            </div>
          </>}</Got>
        </Panel>
        <Latest />
        <Makers since={validators.data?.era_ts ?? null} span={8} /><Keepers read={validators} />
        <Everybody />
        <Did read={deeds} /><Crossed />
        <Programs read={{ ...pairs, data: used, error: pairs.error ?? held.error }} long={long} /><Failed read={deeds} days={span} />
        <Votes read={waiting} now={now} /><Waits read={waiting} now={now} />
        <Costs /><Season />
      </div>
    </Shell>
  )
}
