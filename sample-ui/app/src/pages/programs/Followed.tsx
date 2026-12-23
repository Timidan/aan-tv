import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import { EmbedBadge } from "@/components/EmbedBadge"
import { A, Button, Columns, Facts, Fold, Panel, Skeleton, Spark, Unavailable, Zero } from "@/look"
import { explorerUrl } from "@/lib/api"
import { categories, useBoard, type BoardProgram } from "@/lib/board"
import { STATES as meanings } from "@/lib/plain"
import { fmtDateTime, fmtDay, momentTip, n, plural } from "@/lib/data"
import { subsquare, varaExplorer } from "@/lib/vara"
import { longDay } from "./heads"
import { Listed, Select, SortBy, useOrder, type Col } from "./Listed"

const STATES = [["active", "Used in 14 days"], ["woke up", "Used again after a pause"], ["quiet", "Not used in 14 days"], ["unavailable", "Not read"]] as const
const KIND: Record<string, string> = { defi: "DeFi", infra: "Infrastructure" }, kindOf = (k: string) => KIND[k] ?? k[0].toUpperCase() + k.slice(1)
const count = (v: number | null) => (v === null ? <span className="text-soft">not read</span> : n(v))
const change = (p: BoardProgram) => (p.messages_14d === null || p.previous_14d === null ? null : p.messages_14d - p.previous_14d)

const card = () => explorerUrl("/cards/board.png")
function CopyCard() {
  const [said, setSaid] = useState("")
  const copy = async () => {
    try {
      const png = fetch(card()).then((r) => { if (!r.ok || !r.headers.get("content-type")?.startsWith("image/png")) throw new Error(); return r.blob() })
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })])
      setSaid("Copied")
    } catch { setSaid("Could not copy") }
  }
  return <>{said === "Could not copy" && <a className="lk-link" href={card()} download="vara-board.png">Download the picture</a>}<Button size="small" onClick={copy}><span aria-live="polite">{said || "Copy as a picture"}</span></Button></>
}

/** The programs that AAN-TV counts once a day: those of the agent season, and those an editor listed. */
export function Followed({ q }: { q: string }) {
  const { board, loading, fallback } = useBoard(), [params, setParams] = useSearchParams()
  const kind = params.get("kind") ?? "", state = params.get("state") ?? "", listed = new Set(board.ecosystem.map((p) => p.id)), all = [...board.ecosystem, ...board.agents]
  const put = (k: string, v: string) => setParams((prev) => { if (v) prev.set(k, v); else prev.delete(k); return prev }, { replace: true, preventScrollReset: true })
  const said = (p: BoardProgram) => (p.status === "active" ? "In use" : p.status === "woke up" ? "In use again" : p.status === "unavailable" ? "Not read" : p.quiet_days === null ? "Never used" : `Quiet for ${plural(p.quiet_days, "day")}`)
  const matching = all.filter((p) => (!kind || p.category === kind) && (!q || [p.id, p.name, p.category, p.status, p.storage].join(" ").toLowerCase().includes(q))), rows = matching.filter((p) => !state || p.status === state)
  const cols: Col<BoardProgram>[] = [
    { k: "name", head: "Program", by: (p) => p.name, cell: (p) => <><Link to={`/programs/${p.id}`}>{p.name}</Link><small className="block text-[14px] text-soft">{kindOf(p.category)}</small></> },
    { k: "state", head: "State", by: (p) => (p.status === "quiet" ? p.quiet_days ?? 9999 : p.status === "unavailable" ? null : -1), date: true, wide: true, cell: (p) => <span data-tip={p.status === "woke up" ? "A message arrived after at least seven days without one." : p.status === "active" ? "The program got a message in the last 14 days of the capture." : p.status === "quiet" ? p.quiet_days === null ? "There is no last message on record." : "Whole days from the last recorded message to the capture." : undefined}>{said(p)}</span> },
    { k: "days", head: "Last 14 days", tip: "Each bar counts messages to the program on one day.", width: "16%", wide: true, className: "md:max-xl:hidden", cell: (p) => (p.daily ? <Spark label="Messages received by day" values={p.daily} /> : <span className="text-soft">not read</span>) },
    { k: "messages", head: "Messages", tip: "Messages received in the last 14 days of the capture.", num: true, by: (p) => (p.messages_14d === null ? null : p.messages_14d - (p.quiet_days ?? 9999) / 1e4), cell: (p) => count(p.messages_14d) },
    { k: "change", head: "Change", tip: "Messages in these 14 days minus messages in the 14 days before.", num: true, by: change, cell: (p) => { const d = change(p); return d === null ? count(null) : d ? `${d > 0 ? "+" : "−"}${n(Math.abs(d))}` : <span className="text-soft">none</span> } },
    { k: "senders", head: "Senders", tip: "Different addresses that wrote to the program in those 14 days.", num: true, by: (p) => p.distinct_senders, cell: (p) => count(p.distinct_senders) },
  ]
  const order = useOrder(cols, "messages", "order"), got = all.filter((p) => p.messages_14d).length, until = `in the 14 days to ${longDay(board.captured_at)}`
  const more = (p: BoardProgram) => <div className="grid gap-5">
    {!!p.daily?.some(Boolean) && <Columns label={`Messages to ${p.name} per day`} h={150} series={[{ name: "Messages" }]} cols={p.daily.map((v, i) => ({ label: fmtDay(board.dates[i], true), tick: fmtDay(board.dates[i]), values: [v], partial: i === board.dates.length - 1 ? "so far" : undefined }))} />}
    <Facts rows={[["Last 14 days", count(p.messages_14d)], ["The 14 days before", count(p.previous_14d)], ["On the chain", <span data-tip={p.storage === "Active" ? meanings.Running : p.storage === "Exited" ? meanings["Closed itself"] : p.storage === "Terminated" ? meanings.Ended : p.storage === "absent" ? meanings["No program here"] : undefined}>{p.storage}</span>], ["Listed as", listed.has(p.id) ? `${kindOf(p.category)}, ${(p.source ?? "declared").replace("_", " ")}` : "A program of the agent season"], ["Address", <A className="[overflow-wrap:anywhere]" to={`/programs/${p.id}`}>{p.id}</A>]]} />
    <p className="flex flex-wrap items-center gap-x-6 gap-y-3"><A to={varaExplorer.program(p.id)}>Vara Explorer</A>{p.referendum_index != null && <span><A to={`/referenda/${p.referendum_index}`}>Vote {p.referendum_index}</A> on <A to={subsquare.referendum(p.referendum_index)}>Subsquare</A></span>}{p.repo && <A to={p.repo}>Its code</A>}{p.url && <A to={p.url}>Its website</A>}{!fallback && !loading && <EmbedBadge id={p.id} name={p.name} />}</p>
  </div>
  return (
    <Panel id="followed" title="Listed programs" about="AAN-TV counts messages to these programs once a day." aside={<span className="flex flex-wrap items-center gap-3">{!loading && !fallback && <CopyCard />}<Button size="small" to="/submit">List a program</Button></span>}>
      <p>{loading ? <Skeleton w="28em" h={20} /> : fallback ? board.limitations[0] : <>{got ? n(got) : "None"} of these {n(all.length)} got a message <span data-tip={momentTip(board.captured_at)}>{until}</span>.</>}</p>
      <div className="lk-filters">
        <Select label="Kind" value={kind} onPick={(v) => put("kind", v)}><option value="">Every kind</option>{categories.filter((k) => all.some((p) => p.category === k)).map((k) => <option key={k} value={k}>{kindOf(k)}</option>)}</Select>
        <Select label="State" value={state} onPick={(v) => put("state", v)}><option value="">Any</option>{STATES.map(([k, l]) => <option key={k} value={k}>{l}: {n(matching.filter((p) => p.status === k).length)}</option>)}</Select>
        <SortBy order={order} />
      </div>
      {loading ? <div className="grid gap-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} h={44} />)}</div> : rows.length ? <Listed label="Listed programs" cols={cols} rows={rows} order={order} rowKey={(p) => p.id} top={15} open={more} /> : fallback && !all.length ? <Unavailable what="The listed programs" /> : <Zero>programs match</Zero>}
      {board.limitations.length > 0 && <Fold summary="How they are counted"><ul className="lk-note grid list-disc gap-1.5 pl-4"><li>Read last on {fmtDateTime(Date.parse(board.captured_at)).slice(0, 16)} UTC{board.edition_number != null && <>, for <A to="/editions">edition {board.edition_number}</A></>}.</li>{board.limitations.map((x) => <li key={x}>{x}</li>)}</ul></Fold>}
    </Panel>
  )
}
