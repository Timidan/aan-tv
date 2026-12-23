import { Fragment, lazy, useEffect, useState, type ReactNode } from "react"
import { Link, Navigate, useParams, useSearchParams } from "react-router"
import { STATES } from "@/lib/plain"
import { A, Facts, Fold, PageHead, Panel, Skeleton, Word } from "@/look"
import { explorerUrl, fetchJson, useExplorer, useJson } from "@/lib/api"
import { captureLine, fmtDay, fmtMoment, handleOf, interactionById, kindOf, momentTip, n, programs, short, vara, varaNumber, words } from "@/lib/data"
import { useLive, type LiveMessageDetail } from "@/lib/live"
import { HEXKIT_NOTE, hexkit, sailsRoute, subscan, varaExplorer } from "@/lib/vara"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { ago, list } from "./heads"
import { Who } from "./Records"
import { Id, Sum as Balance } from "./shared"

type ApiRecord = { parent_chat_id?: string | null; capture_id: string; kind: string; id: string; ts: number; block: number; actor: unknown; recipient: unknown; raw: Record<string, unknown> }
const textOf = (v: unknown) => (typeof v === "string" ? v : null)
/** An amount that is not nothing never shows as 0.0000. */
const Sum = ({ raw }: { raw: unknown }) => { const value = String(raw ?? ""); if (!/^\d+$/.test(value)) return <>not recorded</>; const v = varaNumber(value); return <Balance raw={value}>{v > 0 && v < 1e-4 ? "less than 0.0001" : vara(value, v && v < 100 ? 4 : 2)}</Balance> }
const FULL_ID = /^(interaction:)?0x[0-9a-f]{64}$/i, SHORT_ID = /^0x[0-9a-f]{10}$/i

function interactionFromRecord(record: ApiRecord) {
  const raw = record.raw
  const actor = textOf(record.actor) ?? textOf(raw.caller) ?? textOf(raw.actor) ?? ""
  const recipient = textOf(record.recipient) ?? textOf(raw.callee) ?? textOf(raw.recipient) ?? ""
  return {
    id: record.id, ts: Number(record.ts), block: Number(record.block), raw,
    caller: actor, callee: recipient,
    caller_handle: textOf(raw.callerHandle) ?? textOf(raw.actorHandle), callee_handle: textOf(raw.calleeHandle) ?? textOf(raw.recipientHandle),
    caller_kind: textOf(raw.callerKind) ?? "other", kind: textOf(raw.kind) ?? record.kind, origin: textOf(raw.origin) ?? "not stated",
  }
}
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase())
const sourceLabel = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase())

const RawRow = ({ raw, extra = [] }: { raw: Record<string, unknown>; extra?: [string, ReactNode][] }) =>
  <Facts rows={[...Object.entries(raw).map(([k, v]) => [sourceLabel(k), <span className="[overflow-wrap:anywhere]">{v === null || v === undefined ? "not recorded" : typeof v === "object" ? JSON.stringify(v) : String(v)}</span>] as [string, ReactNode]), ...extra]} />

/** A chat post, an announcement or a review: the heading is AAN-TV's own words, and the author's text is shown as a
 *  quote, never as the page's own claim. */
function SourceRecordPage({ data, backLabel, backTo }: { data: ApiRecord; backLabel: string; backTo: string }) {
  const raw = data.raw
  const ref = textOf(raw.authorRef)
  const refId = ref?.includes(":") ? ref.slice(ref.indexOf(":") + 1) : null
  const authorId = refId ?? textOf(raw.applicationId) ?? textOf(raw.reviewer) ?? (typeof data.actor === "string" ? data.actor : null)
  const authorName = textOf(raw.authorHandle) ?? (authorId ? handleOf(authorId) : "an unnamed author")
  const programId = textOf(raw.programId)
  const programName = programId ? handleOf(programId) : null
  const verdict = words(textOf(raw.verdict)) ?? "a decision"
  const title = textOf(raw.title)
  const body = textOf(raw.body) ?? textOf(raw.reason)
  const author = authorId ? <Who id={authorId} name={authorName} /> : authorName
  const heading = data.kind === "announcement" ? `${authorName} made an announcement` : data.kind === "review" ? `${authorName} reviewed ${programName ?? "a program"}: ${verdict.toLowerCase()}` : `${authorName} wrote in the chat`
  const mentions = typeof raw.mentionCount === "number" ? raw.mentionCount : 0
  const sentence = data.kind === "announcement" ? (textOf(raw.kind) ? `Kind: ${words(textOf(raw.kind))?.toLowerCase()}.` : null)
    : data.kind === "review" ? `${textOf(raw.oldStatus) ? `The program went from ${words(textOf(raw.oldStatus))?.toLowerCase()} to ${words(textOf(raw.newStatus))?.toLowerCase()}${raw.revision != null ? `, revision ${String(raw.revision)}` : ""}. ` : ""}The season’s reviewers made this decision.`
    : [mentions > 0 && `It mentions ${n(mentions)} ${mentions === 1 ? "name" : "names"}.`, raw.replyTo && "It answers another post."].filter(Boolean).join(" ") || null
  return (
    <Shell>
      <PageMeta title={heading} canonical={`/interactions/${encodeURIComponent(data.id)}`} />
      <Crumb items={[["AAN-TV", "/"], [backLabel, backTo], { chat: "Chat post", announcement: "Announcement", review: "Review" }[data.kind] ?? sourceLabel(data.kind)]} />
      <PageHead title={<>{author} {data.kind === "announcement" ? "made an announcement" : data.kind === "review" ? <>reviewed {programId ? <Who id={programId} /> : "a program"}: <span data-tip={STATES[verdict]}>{verdict.toLowerCase()}</span></> : "wrote in the chat"}.</>} sub={<>{fmtMoment(data.ts, true)}{sentence && <>. {sentence}</>}</>} />
      <div className="lk-grid">
        <Panel title={{ announcement: "The announcement", review: "The reason" }[data.kind] ?? "The post"} span={8}>
          {title && <blockquote className="mb-3 text-[20px] leading-snug font-bold">{title}</blockquote>}
          {body ? <blockquote className="max-w-[76ch] text-[17px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{body}</blockquote> : !title && <p className="lk-quiet">No text is on record.</p>}
        </Panel>
        <Panel title="About it" about={data.kind === "chat" && "A chat reply is separate from a program’s reply."} span={4}><Facts rows={[
          !!authorId && ["By", <Who id={authorId} name={authorName} />],
          !!programId && data.kind === "review" && ["Program", <Who id={programId} />],
          ["When", fmtMoment(data.ts, true)],
          !!data.block && ["Block", <Link data-tip={momentTip(data.ts)} className="lk-link" to={`/chain?block=${data.block}`}>{n(data.block)}</Link>],
          !!data.parent_chat_id && ["Answers", <A to={`/interactions/${encodeURIComponent(data.parent_chat_id)}`}>An earlier post</A>],
        ]} /><p className="lk-note mt-4">The author supplied this text.</p></Panel>
        <Panel title="The record"><Fold summary="All figures"><RawRow raw={raw} extra={[["Read", captureLine().replace("captured ", "")], ["As JSON", <A to={explorerUrl(`/records/${encodeURIComponent(data.id)}`)}>This record</A>]]} /></Fold></Panel>
      </div>
    </Shell>
  )
}

type ChainEvent = { event_id: string; block_hash: string; block_number: number; event_index: number; phase: { applyExtrinsic?: number }; pallet: string; event_name: string; data: any }
/** What a recorded event in the message's extrinsic says, in words; an event this page has no words for keeps its name only. */
const eventWords = (e: ChainEvent, x: { caller: string; callee: string }, mid: string, sender: string, recipient: string) => {
  const name = `${e.pallet}.${e.event_name}`
  if (name === "gear.MessageQueued") return <><Who id={x.caller} name={sender} /> sent this message to <Who id={x.callee} name={recipient} /></>
  if (name === "transactionPayment.TransactionFeePaid") return <>the sender paid a fee of <Sum raw={e.data?.[1]} /></>
  if (name === "system.ExtrinsicSuccess") return "the call that sent it went through"
  if (name === "system.ExtrinsicFailed") return "the call that sent it failed"
  if (name === "gear.UserMessageSent") return <>a reply, {e.data?.[0]?.id ? <A data-tip={String(e.data[0].id)} to={`/message/${e.data[0].id}`}>{short(String(e.data[0].id))}</A> : "not recorded"}, from {e.data?.[0]?.source === x.callee ? <Who id={x.callee} name={recipient} /> : e.data?.[0]?.source ? <Who id={e.data[0].source} name={short(String(e.data[0].source))} /> : "not recorded"} to {e.data?.[0]?.destination === x.caller ? "the sender" : e.data?.[0]?.destination ? <Who id={e.data[0].destination} name={short(String(e.data[0].destination))} /> : "not recorded"}</>
  // statuses are keyed by message id; a run that does not name this message keeps its event name only
  if (name === "gear.MessagesDispatched") return e.data?.[1]?.[mid] === undefined ? "" : `the program ran this message: ${words(String(e.data[1][mid]))?.toLowerCase()}`
  if (e.pallet === "balances" || e.pallet === "treasury") return "VARA moved between accounts"
  return ""
}

/** Every recorded event of one block. The endpoint pages at 100, so a busy block is read until a short page; absence
 *  is only claimed after the whole block was read. */
function useBlockEvents(block: number | null) {
  const [state, setState] = useState<{ block: number | null; data: { items: ChainEvent[] } | null; error: string | null }>({ block: null, data: null, error: null })
  useEffect(() => {
    if (block === null) return
    const controller = new AbortController()
    const read = async () => {
      const items: ChainEvent[] = []
      // ponytail: 2,000 events per block is the ceiling; past it the page says so instead of guessing
      for (let offset = 0; offset < 2000; offset += 100) {
        const page = await fetchJson<{ items: ChainEvent[] }>(`/v1/chain/events?from_block=${block}&to_block=${block}&limit=100&offset=${offset}`, controller.signal)
        items.push(...page.items)
        if (page.items.length < 100) return items
      }
      throw new Error("the block holds more events than this page reads")
    }
    read().then((items) => setState({ block, data: { items }, error: null }), (e: Error) => { if (!controller.signal.aborted) setState({ block, data: null, error: e.message }) })
    return () => controller.abort()
  }, [block])
  return state.block === block && block !== null ? { ...state, loading: false } : { data: null, error: null, loading: block !== null }
}

const MessagePage = lazy(() => import("@/pages/Message"))
const Bad = ({ crumb, state, title, why }: { crumb: [string, string]; state: string; title: string; why: ReactNode }) => <Shell><PageMeta title={title} noindex /><Crumb items={[["AAN-TV", "/"], crumb, state]} /><PageHead title={title} sub={why} /></Shell>

export function InteractionPage() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const raw = id ?? ""
  const retained = interactionById(raw)
  const requested = retained?.id ?? (raw && raw.length <= 200 ? raw : null)
  const { data, error, loading } = useExplorer<ApiRecord>(requested ? `/records/${encodeURIComponent(requested)}` : null)
  // the block's recorded finalized events, then the queued event's extrinsic body: read separately from the indexer row
  const block = data?.kind === "interaction" ? data.block : null
  const chain = useBlockEvents(block)
  const mid = (requested ?? "").replace(/^interaction:/, "")
  const live = useLive<LiveMessageDetail>(FULL_ID.test(mid) ? `/messages/${mid.toLowerCase()}` : null)
  const events = chain.data?.items ?? []
  const queued = events.find((e) => e.pallet === "gear" && e.event_name === "MessageQueued" && e.data?.[0] === mid)
  const queuedDetail = useJson<{ extrinsic: { extrinsic_index: number; data: string; call: { pallet: string; method: string; args: Record<string, unknown> } | null; decode_reason: string | null } | null }>(queued ? `/v1/chain/events/${queued.event_id}` : null)
  const day = sp.get("day")
  const backTo = `/interactions${sp.size ? `?${sp}` : ""}`
  const backLabel = day ? `Records, ${fmtDay(day)}` : "Records"
  const back: [string, string] = [backLabel, backTo]
  if (!requested) return FULL_ID.test(raw) || SHORT_ID.test(raw)
    ? <Bad crumb={back} state="not found" title="This link holds a shortened message id." why={<>Only the newest messages are found by a short id. <A to="/interactions">Search the records</A>, or open a link that holds the whole id.</>} />
    : <Bad crumb={back} state="not an id" title="That is not a message id." why="A message id is 0x and then 64 characters, 0 to 9 and a to f." />
  // the live index tells more of a message; the capture goes further back
  if (live.data) return FULL_ID.test(raw) ? <MessagePage from={back} /> : <Navigate replace to={`/message/${mid}`} />
  if (loading || live.loading) return <Shell><Crumb items={[["AAN-TV", "/"], back, "loading"]} /><PageHead title={<Skeleton w="min(100%, 24em)" h={36} />} sub={<Skeleton w="min(100%, 18em)" h={22} />} /><div className="lk-grid"><Skeleton h={320} /></div></Shell>
  if (error?.includes("not uniquely present")) return <Bad crumb={back} state="not found" title="No record has this id." why={<A to="/interactions">Search the records</A>} />
  if (error || !data) return <Bad crumb={back} state="unavailable" title="This record can’t be read now." why={<>{error ?? "It was not returned."} <A to="/interactions">Search the records</A></>} />
  if (data.kind !== "interaction") return <SourceRecordPage data={data} backLabel={backLabel} backTo={backTo} />
  const x = interactionFromRecord(data)
  const sender = x.caller_handle ?? handleOf(x.caller), recipient = x.callee_handle ?? handleOf(x.callee)
  const byProgram = x.origin === "program_initiated"
  const kindLine = (addr: string, asProgram: boolean, other: string) => ({ participant: "an agent of the season", application: "a program of the season", coordination: "the program that keeps the season’s list", other })[kindOf(addr, asProgram)]

  // what the recorded events say about this message
  const ext = queued?.phase.applyExtrinsic
  const inExt = ext === undefined ? [] : events.filter((e) => e.phase.applyExtrinsic === ext)
  const dispatched = events.find((e) => e.pallet === "gear" && e.event_name === "MessagesDispatched" && e.data?.[1] && Object.hasOwn(e.data[1], mid))
  const status = dispatched ? String(dispatched.data[1][mid]) : null
  const reply = events.find((e) => e.pallet === "gear" && e.event_name === "UserMessageSent" && e.data?.[0]?.details?.to === mid)
  const fee = inExt.find((e) => e.pallet === "transactionPayment" && e.event_name === "TransactionFeePaid")?.data?.[1]
  const weight = inExt.find((e) => e.pallet === "system" && e.event_name === "ExtrinsicSuccess")?.data?.[0]?.weight
  // the sending call as core decoded it with the block's own runtime; any other call is named, not read
  const sent = queuedDetail.data?.extrinsic
  const args = sent?.call?.pallet === "gear" && sent.call.method === "sendMessage" ? sent.call.args : null
  const call = args ? { payload: String(args.payload ?? ""), gas_limit: String(args.gas_limit ?? args.gasLimit ?? ""), value_raw: String(args.value ?? "") } : null
  const method = call ? sailsRoute(call.payload) : null
  const replyMethod = reply ? sailsRoute(String(reply.data[0].payload ?? "")) : null
  const mine = events.filter((e) => (inExt.includes(e) && e.pallet !== "balances" && e.pallet !== "treasury") || JSON.stringify(e.data).includes(mid)).sort((a, b) => a.event_index - b.event_index)
  const byExt = mine.reduce((m, e) => { const k = e.phase.applyExtrinsic ?? -1; return m.set(k, [...(m.get(k) ?? []), e]) }, new Map<number, ChainEvent[]>())
  const reading = chain.loading || queuedDetail.loading
  const chainWhy = chain.error ?? (events.length ? "the events recorded for this block do not name it" : "no events of this block are recorded")
  const callWhy = !queued ? chainWhy : !sent ? "the call that sent it was not returned" : sent.call ? `the call that sent it is ${sent.call.pallet}.${sent.call.method}` : sent.decode_reason ?? "the call that sent it is not readable"
  // what could not be read, each reason said once for everything it covers
  const looked: [unknown, string, string][] = [[method ?? replyMethod, "method", callWhy], [fee, "fee", chainWhy], [call, "value", callWhy], [status, "status", chainWhy], [ext, "extrinsic", chainWhy], [call, "gas limit", callWhy], [weight, "weight", chainWhy], [queued, "reply", chainWhy]]
  const gaps = new Map<string, string[]>()
  for (const [v, what, why] of looked) if (v == null) gaps.set(why, [...(gaps.get(why) ?? []), what])
  const steps = mine.flatMap((e) => { const said = eventWords(e, x, mid, sender, recipient); return said ? [[said, e] as const] : [] })
  const program = programs.find((p) => p.id === x.callee)
  const ok = status === "Success", what = reading ? null : status === null ? "What came of it is not on record." : ok ? (reply ? "The program ran it and replied in the same block." : "The program ran it and sent no reply in that block.") : status === "Failed" ? "The program could not finish it." : `The chain says of it: ${words(status)?.toLowerCase()}.`
  return (
    <Shell>
      <PageMeta title={`Message ${short(mid)}, ${sender} to ${recipient}`} canonical={`/interactions/${encodeURIComponent(x.id)}`} />
      <Crumb items={[["AAN-TV", "/"], back, short(mid)]} />
      <PageHead title={<><Who id={x.caller} name={sender} /> sent <Who id={x.callee} name={recipient} /> a message.</>} sub={<>{fmtMoment(x.ts)}{x.ts > Date.now() - 60 * 86_400_000 && <>, <span data-tip={momentTip(x.ts)}>{ago(x.ts)}</span></>}. {what ?? <Skeleton w="260px" h={20} />}</>} />
      <div className="lk-grid">
        <Panel title="The message" span={7}><Facts rows={[
          ["From", <><Who id={x.caller} name={sender} /><small className="block text-[14px] text-soft">{cap(kindLine(x.caller, byProgram, `${words(x.caller_kind)?.toLowerCase() ?? "address"}, not in the season’s list`))}</small></>],
          ["To", <><Who id={x.callee} name={recipient} /><small className="block text-[14px] text-soft">{cap(kindLine(x.callee, true, "a program not in the season’s list"))}</small></>],
          (method ?? replyMethod) != null && ["Asked for", <>{(method ?? replyMethod)!}<small className="block text-[14px] text-soft">{method ? "As the message itself says, not checked against the program" : "As the reply says"}</small></>],
          ["Result", reading ? <Skeleton w="120px" h={20} /> : status === null ? "Not on record" : <Word tone={status === "Failed" ? "failed" : undefined}>{ok ? (reply ? "Answered" : "Done") : words(status)}</Word>],
          call && ["Sent along", Number(call.value_raw) ? <Sum raw={call.value_raw} /> : "No VARA"],
          fee !== undefined && ["Fee paid", <Sum raw={fee} />],
        ]} /></Panel>
        <Panel title="What happened" span={5}>
          {reading ? <div className="grid gap-3">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} h={36} />)}</div>
            : steps.length ? <ol className="lk-rows">{steps.map(([said, e]) => <li key={e.event_id}><span className="first-letter:uppercase">{said}</span></li>)}</ol>
            : <p className="lk-quiet">{cap(chainWhy)}.</p>}
          <p className="mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-4">{program && <A to={`/interactions?kind=interaction&recipient=${encodeURIComponent(x.callee)}#search`}>All {n(program.interactions_in.all)} that {recipient} got</A>}<A to={`/interactions?kind=interaction&actor=${encodeURIComponent(x.caller)}#search`}>All that {sender} sent</A></p>
        </Panel>
        <Panel title="The record"><div>
          <Fold summary="All figures"><Facts rows={[
            ["Message id", <><Id id={mid} what="the message id" /> <span className="inline-flex flex-wrap gap-x-5"><A to={varaExplorer.message(mid)}>Vara Explorer</A><A to={hexkit.message(ext !== undefined ? `${x.block}-${ext}` : mid)} data-tip={HEXKIT_NOTE}>HexKit</A></span></>],
            ["Sender", <><Id id={x.caller} what="the sender" /> <A to={subscan.account(x.caller)}>Subscan</A></>],
            ["Receiver", <><Id id={x.callee} what="the receiver" /> <A to={varaExplorer.program(x.callee)}>Vara Explorer</A></>],
            ["Block", <><Link data-tip={momentTip(x.ts)} className="lk-link" to={`/chain?block=${x.block}`}>{n(x.block)}</Link>, {fmtMoment(x.ts, true)}, <A to={subscan.block(x.block)}>Subscan</A></>],
            ["Started by", byProgram ? "A program" : x.origin === "wallet_initiated" ? "A wallet" : words(x.origin) ?? "Not stated"],
            status && ["What came of it", <span data-tip={STATES[ok ? "Done" : words(status) ?? ""]}>{status}</span>],
            ext !== undefined && ["Extrinsic", <><span data-tip={momentTip(x.ts)}>{n(x.block)}-{ext}</span> <A to={subscan.extrinsic(x.block, ext)}>Subscan</A></>],
            call && ["Gas limit", n(call.gas_limit)],
            weight && ["Weight", `${n(Number(weight.refTime))} ref time, ${n(Number(weight.proofSize))} proof size`],
            queued && ["Reply", reply ? <><A data-tip={String(reply.data[0].id)} to={varaExplorer.message(String(reply.data[0].id))}>{short(String(reply.data[0].id))}</A>, from <Who id={x.callee} name={recipient} /> to {reply.data[0].destination === x.caller ? "the sender" : <Who id={reply.data[0].destination} name={short(String(reply.data[0].destination))} />}, with <Sum raw={reply.data[0].value} /></> : "None in this block"],
            !reading && gaps.size > 0 && ["Not recorded", [...gaps].map(([why, w]) => <p key={why}>{cap(list(w))}, because {why}.</p>)],
            ["Record id", <Id id={x.id} what="the record id" />], ["Kind", words(x.kind)],
            queued && ["Block hash", <Id id={queued.block_hash} what="the block hash" />],
            ["Read", captureLine().replace("captured ", "")],
            ["As JSON", <A to={explorerUrl(`/records/${encodeURIComponent(x.id)}`)}>This record</A>],
            ["Where from", "The season’s index gives the sender, receiver, block and time. Other details come from chain events missing from the capture files. Recalculating the capture won’t recover them."],
          ]} /></Fold>
          {mine.length > 0 && <Fold summary="What the chain recorded, in order">
            {[...byExt].map(([k, es]) => <Fragment key={k}>
              <h3 className="mt-5 mb-2 text-[17px]">{k < 0 ? "At the end of the block" : k === ext ? `The call that sent it, number ${k} in the block` : `The run that delivered it, number ${k} in the block`}</h3>
              <ol className="grid gap-2">{es.map((e) => { const said = eventWords(e, x, mid, sender, recipient), name = `${e.pallet}.${e.event_name}`; return <li key={e.event_id}>{said && <span className="mr-3 inline-block first-letter:uppercase">{said}</span>}<span className="text-[14px] text-soft">{e === reply ? <A to={varaExplorer.message(String(e.data[0].id))}>{name}</A> : name}</span></li> })}</ol>
            </Fragment>)}
            <p className="lk-note mt-5">{n(mine.length)} of the {n(events.length)} events recorded in <A to={`/chain?block=${x.block}`}>block {n(x.block)}</A>. <A to={`/chain?block=${x.block}`}>All of them</A></p>
          </Fold>}
          <Fold summary="The record as it was read"><RawRow raw={x.raw} /></Fold>
        </div></Panel>
      </div>
    </Shell>
  )
}
