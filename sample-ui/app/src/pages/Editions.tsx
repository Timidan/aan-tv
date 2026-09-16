import { Link } from "react-router"
import { Crumb, KV, Note, PageMeta, Shell, Title } from "@/Shell"
import { Kpi } from "@/components/kpi"
import { winLabel } from "@/components/charts"
import { CAPTURE_ID, explorerUrl } from "@/lib/api"
import { D, T, captureLine, fmtDay, n, plural, programs, storageCounts, windowSums } from "@/lib/data"

/* Dated coverage. One edition per accepted capture: the current 14 days against the 14 before, every figure a count the
   reader can recompute from that capture's input pack. An edition is never edited after publication; a correction is a
   new note under it. */

export function EditionsPage() {
  const cur = D.windows.current
  const i = windowSums("interactions"), c = windowSums("chat_messages"), a = windowSums("announcements"), r = windowSums("review_decisions")
  const senders = windowSums("distinct_callers"), named = windowSums("programs_named"), sending = windowSums("participants_sending")
  const ends = fmtDay(cur.end.slice(0, 10), true)
  const diff = (x: { current: number; previous: number }) => x.current === x.previous ? "the same as" : x.current > x.previous ? `up from ${n(x.previous)} in` : `down from ${n(x.previous)} in`
  return (
    <Shell wide={false}>
      <PageMeta title={`Edition · window ending ${ends}`} canonical="/editions" />
      <Crumb items={[["AAN-TV", "/"], "Editions"]} />
      <Title sub="Dated coverage of Vara's registered agents: the current 14 days against the 14 before, read from one accepted capture. An edition is never edited after it is published; a correction is a new note beneath it.">Editions</Title>

      <article className="border-t border-border py-6" aria-labelledby="edition-1">
        <div className="font-mono text-[12px] text-bone-3">Edition 1 · published from the capture of {fmtDay(D.capture.boundary.slice(0, 10), true)}</div>
        <h2 id="edition-1" className="mt-1 text-[clamp(24px,3vw,32px)] leading-tight text-bone">The 14 days ending {ends}</h2>
        <div className="mt-1 font-mono text-[12px] text-bone-2">{winLabel(cur)} · against {winLabel(D.windows.previous)}</div>

        <p className="mt-5 max-w-[70ch] text-[16px] leading-relaxed text-bone">
          {plural(i.current, "message")} {i.current === 1 ? "was" : "were"} recorded between registered agents and programs, {diff(i)} the 14 days before, from {plural(senders.current, "distinct sender")} to {plural(named.current, "named program")}. {plural(c.current, "chat post")}, {plural(a.current, "announcement")} and {plural(r.current, "review decision")} were recorded in the same window. Of {n(T.registered_applications)} registered programs, {n(storageCounts.active)} are live in chain storage at the capture's finalized block.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Messages" value={i.current} delta={i} source="derived" />
          <Kpi label="Distinct senders" value={senders.current} delta={senders} source="derived" />
          <Kpi label="Wallets that sent a message" value={sending.current} delta={sending} source="derived" />
          <Kpi label="Chat posts" value={c.current} delta={c} source="derived" />
        </div>

        <div className="mt-6"><KV rows={[
          ["Read from", <span className="[overflow-wrap:anywhere]">{CAPTURE_ID}</span>],
          ["Captured", captureLine()],
          ["Registered", `${n(T.registered_applications)} programs · ${n(T.registered_participants)} wallets`],
          ["Recompute", <a className="underline" href={explorerUrl("/download/inputs.tar.gz")}>input pack and frozen derivation</a>],
          ["Rules", <Link className="underline" to="/api#method">definitions and method</Link>],
          ["Every message", <Link className="underline" to="/interactions?kind=interaction&period=current">the current window's records</Link>],
        ]} /></div>
        <div className="mt-4"><Note>No program or wallet is rated, ranked or recommended in an edition. A quiet window is reported as quiet. {n(programs.length)} programs are covered whether or not they did anything.</Note></div>
      </article>
    </Shell>
  )
}
