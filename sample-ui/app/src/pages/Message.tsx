import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Link, Navigate, useParams } from "react-router"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { Party, learn, nameOf, shapeOf, useNames } from "@/components/between"
import { Messages, RESULT } from "@/components/messages"
import { Term } from "@/components/Term"
import { span } from "@/components/waiting/words"
import { A, Button, Facts, Fold, PageHead, Panel, Skeleton, Table, Unavailable, Word } from "@/look"
import { explorerUrl, fetchJson } from "@/lib/api"
import { fmtDay, fmtMoment, n, plural, short } from "@/lib/data"
import { useLive, type Hex, type LiveMessageDetail, type LiveProgram, type LiveStatus, type Page, type Read } from "@/lib/live"
import { subscan, varaExplorer } from "@/lib/vara"
import { fault } from "./network/say"
import { asked as askedFor, known as knownDeed, told, whatHappened } from "./programs/sentence"
import { Bytes, Id, InterfaceText, Sum, textsIn } from "./programs/shared"
import "./message.css"

const captured: Read = (path, signal) => fetchJson(explorerUrl(path), signal)
/** An id that is not held (404) or not an id (400) is absent; any other error means the reading failed. */
const none = (status: number | null) => status === 404 || status === 400
const SHOWN = 20, lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1), upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "Names.SetPrimary" as words: "set primary". */
const spoken = (method: string) => method.split(".").at(-1)!.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
/** The steps in the words of someone who has not met a queue before. */
const STEP: Record<string, string> = { Queued: "Sent, and put in the program’s queue", Woken: "Went on", Finished: "The program ran it to the end", Replied: "The program replied" }

/** `/message/:id`, and `/interactions/:id` when the live index holds the message. */
export default function MessagePage({ from = ["Activity", "/board"] }: { from?: [string, string] }) {
  const asked = (useParams().id ?? "").replace(/^interaction:/, "").toLowerCase()
  const valid = /^0x[0-9a-f]{64}$/.test(asked)
  // only a message that has not ended is read again
  const [every, setEvery] = useState<number>()
  const read = useLive<LiveMessageDetail>(valid ? `/messages/${asked}` : null, every), error = read.error
  const m = read.fresh ? read.data : null
  const next = m?.outcome === "queued" || m?.outcome === "waiting" ? 6000 : undefined
  if (next !== every) setEvery(next)
  // what the live index does not hold may be in the capture, which goes further back
  const absent = !m && none(read.status)
  const record = useLive<{ id: string }>(absent ? `/records/interaction:${asked}` : null, undefined, captured), older = record.data

  if (older) return <Navigate replace to={`/interactions/${encodeURIComponent(older.id)}`} />
  return (
    <Shell>
      <PageMeta title={m ? `${m.method ?? "Message"} from ${nameOf(m.from).name}` : "Message"} canonical={`/message/${m?.id ?? asked}`} noindex={!m} />
      <Crumb items={[["AAN-TV", "/"], from, valid ? `Message ${short(asked)}` : "Message"]} />
      {!valid ? <PageHead title="That is not a message id." sub="A message id is 0x and then 64 characters, 0 to 9 and a to f." />
        : absent && !record.loading ? <Absent id={asked} failed={none(record.status) ? null : record.error} />
        : error && !m && !absent ? <><PageHead title="This message could not be read just now." /><Unavailable what="The message" why={error} /></>
        : m ? <Message m={m} asked={asked} />
        : <Waits />}
    </Shell>
  )
}

/** The place of a message while it is read. */
const Waits = () => <div role="status"><span className="sr-only">Reading the message</span><PageHead title={<Skeleton w="min(100%, 26em)" h={38} />} sub={<Skeleton w="min(100%, 20em)" h={24} />} /><div className="lk-grid"><Skeleton className="ms-half" h={420} /><Skeleton className="ms-half" h={420} /></div></div>

function Absent({ id, failed }: { id: string; failed: string | null }) {
  const status = useLive<LiveStatus>("/status").data
  return <>
    {/* the older records were not read, so nothing here says the id does not exist */}
    <PageHead title={failed ? "This id is not among the messages read here." : "No message with this id has been read."}
      sub={!status ? undefined : status.read.length === 1 ? <>Messages here start on {fmtDay(status.first_ts!, true)}, at <A to={`/chain?block=${status.first!}`}>block {n(status.first!)}</A>.</> : "Some blocks have not been read yet."} />
    {failed && <div className="mb-4"><Unavailable what="The older records, and it may be one of those" why={failed} /></div>}
    <p className="flex flex-wrap gap-3"><Button to={varaExplorer.search(id)}>Look on Vara Explorer</Button><Button to={`/address/${id}`}>Open it as an address</Button></p>
  </>
}

const Who = ({ id, asProgram }: { id: Hex; asProgram: boolean }) => <Link to={`/${asProgram ? "programs" : "address"}/${id}`}>{useNames(id, asProgram).name}</Link>
const Side = ({ id, asProgram }: { id: Hex; asProgram: boolean }) => <Link className="inline-flex max-w-full underline-offset-4 hover:underline" to={`/${asProgram ? "programs" : "address"}/${id}`}><Party id={id} asProgram={asProgram} /></Link>

/** What happened to it, step by step. A time is given where it moves on. */
function Steps({ m }: { m: LiveMessageDetail }) {
  const steps = useMemo(() => told(m.steps), [m]), [all, setAll] = useState(false), one = steps.every((s) => s.block === m.block)
  return (
    <Panel title="What happened" aside={steps.length > 1 && one ? <span className="text-[14px] text-soft">All in one <Term word="block">block</Term></span> : undefined}>
      {!steps.length ? <p>None of its steps has been read.</p> : <ol className="ms-steps">{(all ? steps : steps.slice(0, 14)).map((s, i) => {
        const text = STEP[s.label] ?? s.label, bad = s.kind === "failed", detail = bad && s.detail ? fault(s.detail).say : s.detail
        return <li key={i}><i aria-hidden>{i + 1}</i><span>{bad ? <Word tone="failed">{text}</Word> : s.message ? <Link to={`/message/${s.message}`}>{text}</Link> : <b>{text}</b>}{detail && <small>{detail}</small>}</span>
          <small>{!i ? <time dateTime={new Date(s.ts).toISOString()}>{fmtMoment(s.ts, true)}</time> : s.block !== steps[i - 1].block && `${span(s.ts - m.ts)} later`}</small></li>
      })}</ol>}
      {steps.length > 14 && !all && <p className="lk-all"><Button kind="quiet" onClick={() => setAll(true)}>Show all {n(steps.length)}</Button></p>}
      {m.hidden_in_block > 0 && <p className="lk-note mt-3">{plural(m.hidden_in_block, "message")} from one program to another ran in <A to={`/chain?block=${m.block}`}>this block</A>. Vara does not publish what they say.</p>}
    </Panel>
  )
}

/** What it asked for and what came back, and both as the chain holds them. */
function Said({ m, program }: { m: LiveMessageDetail; program: string }) {
  const event = m.entry === "event", byProgram = event || m.entry === "sent", replied = m.reply?.code === "Success.Manual" ? m.reply : null
  const method = m.method && !/^(New|Create)$/.test(m.method) ? spoken(m.method) : null, deed = knownDeed(m, program), texts = textsIn(m.payload)
  const unnamed = !m.payload_size ? m.payload_size === null ? "Not stated in the block" : "It carries no words, only its sender and any VARA with it"
    : m.interface ? <>{byProgram ? "It is" : "It calls"} entry {m.interface.entry} of interface {m.interface.id}, which is not published on the chain</>
    : m.entry === "init" ? "To be started" : `${plural(m.payload_size, "byte")} whose meaning is not published on the chain`
  return (
    <Panel title={byProgram ? "What it says" : "Request and answer"}>
      <Facts rows={[
        [event ? "Event" : byProgram ? "Contents" : "Asked for", method ? <>{upper(deed?.[3] ?? method)}<small className="block text-[14px] text-soft">{m.method}</small></> : unnamed],
        texts.length > 0 && ["Words in it", <ul>{texts.map((t, i) => <li key={i}><q>{t}</q></li>)}</ul>],
        !byProgram && ["Answer", replied?.text ? <q>{replied.text}</q> : replied ? replied.payload_size ? `A reply of ${plural(replied.payload_size, "byte")}, not in plain words` : "An empty reply"
          : shapeOf(m.outcome) === "failed" ? <>None. {m.reason && <>The program gave the reason <q>{m.reason.replace(/^Stopped with an error: /, "")}</q></>}</> : m.end_block === null ? "None yet" : "None. The program sent no reply of its own"],
      ]} />
      <div className="ms-raw">
        <Fold summary="Raw data"><div className="grid gap-5">
          {m.payload_size === null ? <p>Not stated in the block.</p> : <Bytes hex={m.payload} size={m.payload_size} what={event ? "Event" : "Message"} />}
          {!!m.reply?.payload_size && <Bytes hex={m.reply.payload} size={m.reply.payload_size} what="Reply" />}
        </div></Fold>
        {m.interface?.source_code && <Interface code={m.interface.source_code} />}
      </div>
    </Panel>
  )
}

function Message({ m, asked }: { m: LiveMessageDetail; asked: string }) {
  const event = m.entry === "event", byProgram = event || m.entry === "sent", other = byProgram ? m.from : m.to, program = useNames(other, true).name
  const { data: named, loading } = useLive<Page<LiveProgram>>(`/programs?q=${other}&limit=1`)
  useEffect(() => { if (named) learn(named.items.map((p) => ({ ...p, kind: "program" }))) }, [named])
  const [all, setAll] = useState(false), [before, whom, after] = askedFor(m, program), shape = shapeOf(m.outcome)
  // the reason in plain words here; the program's own words stand under "Answer"
  const plain = m.reason && m.outcome === "failed" ? { ...m, reason: `Stopped: ${lower(fault(m.reason).say)}` } : m
  const steps = told(m.steps), long = steps.length > 7, said = <Said m={m} program={program} />
  if (loading && !named && program === short(other)) return <Waits /> // its name changes the sentence in the heading

  return (
    <>
      <PageHead title={<span className="ms-title"><Who id={m.from} asProgram={byProgram} /> {before}{whom && <> <Who id={m.to} asProgram={!byProgram} /></>}{m.method ? after.replace(m.method, `“${spoken(m.method)}”`) : after}.</span>}
        sub={<>{whatHappened(plain)}{asked !== m.id && " The id in this link is the reply to this message."}</>} />
      <div className="lk-grid">
        <div className="ms-stack" data-span="7"><Steps m={m} />{!long && said}</div>
        <div className="ms-stack" data-span="5"><Panel title="Facts"><div className="ms-facts">
          <Facts rows={[
            ["From", <Side id={m.from} asProgram={byProgram} />],
            !event && ["To", <Side id={m.to} asProgram={!byProgram} />],
            !event && ["Result", shape === "ran" ? m.outcome === "answered" ? "Done, with a reply" : m.outcome === "done" ? "Done, no reply" : RESULT[m.outcome] : <Word tone={shape === "failed" ? "failed" : undefined}>{RESULT[m.outcome]}</Word>],
            ["Sent", <time dateTime={new Date(m.ts).toISOString()}>{fmtMoment(m.ts, true)}</time>],
            !byProgram && ["Finished", m.end_block === null ? "Not yet" : <A to={`/chain?block=${m.end_block}`}>{m.end_block === m.block ? "In the same block" : `${plural(m.end_block - m.block, "block")} later`}</A>],
            !event && ["VARA with it", m.value === null ? "Not stated in the block" : <Sum raw={m.value} />],
            !!m.reply && BigInt(m.reply.value) > 0n && ["VARA in the reply", <Sum raw={m.reply.value} />],
            !!m.voucher && ["Fees", <>Paid with a <Term word="voucher">voucher</Term></>],
            ["Block", <A to={`/board?from=${m.block - 1}&to=${m.block}`}>{n(m.block)}</A>],
            !byProgram && !m.children.length && m.end_block !== null && ["Caused", `No message${m.hidden_in_block > 0 || m.waits > 0 ? " to a wallet" : ""} and no event`],
            ["Look it up on", <span className="flex flex-wrap gap-x-5 gap-y-1"><A to={varaExplorer.message(m.id)}>Vara Explorer</A><A to={m.extrinsic ? `https://vara.subscan.io/extrinsic/${m.extrinsic}` : subscan.block(m.block)}>Subscan</A></span>],
          ]} />
        </div></Panel>{long && said}</div>
        {m.parent && <Panel title={m.entry === "reply" ? "What it answers" : "What caused it"}><Cause id={m.parent} /></Panel>}
        {m.children.length > 0 && <Panel title="What it caused">
          <Messages items={all ? m.children : m.children.slice(0, SHOWN)} me={m.children.every((c) => c.entry === "event") ? m.from : undefined} label="What it caused" />
          {m.children.length > SHOWN && !all && <p className="lk-all"><Button kind="quiet" onClick={() => setAll(true)}>{m.child_count > m.children.length ? `Show the first ${n(m.children.length)} of ${n(m.child_count)}` : `Show all ${n(m.children.length)}`}</Button></p>}
          {m.child_count > m.children.length && (all || m.children.length <= SHOWN) && <p className="lk-note mt-3">These are the first {n(m.children.length)} of {n(m.child_count)}.</p>}
        </Panel>}
        <Panel title="Exact ids">
          <Facts rows={[
            ["Message", <Id id={m.id} what="the message id" />],
            m.reply && ["Reply", <Id id={m.reply.id} what="the reply id" />],
            ["Sender", <Id id={m.from} what="the sender" />],
            !event && ["Recipient", <Id id={m.to} what="the recipient" />],
            ["Block hash", <Id id={m.block_hash} what="the block hash" />],
            !!m.extrinsic && ["Transaction", <Id id={m.extrinsic} what="the transaction hash" />],
            !!m.voucher && ["Voucher", <Id id={m.voucher} what="the voucher id" />],
            !!m.gas_limit && ["Work allowed", <>{n(m.gas_limit)} units of <Term word="gas">gas</Term></>],
          ]} />
          {(steps.length < m.steps.length || m.step_count > m.steps.length) && <div className="mt-3"><Fold summary={m.step_count > m.steps.length ? `The first ${n(m.steps.length)} of ${n(m.step_count)} steps, one by one` : `Every step one by one, ${n(m.step_count)}`}>
            <Table label="Steps" rows={m.steps.map((s, i) => ({ ...s, i }))} rowKey={(s) => String(s.i)} cols={[
              { head: "Step", cell: (s) => s.label }, { head: "Said", cell: (s) => (s.message ? <A to={`/message/${s.message}`}>{s.detail ?? short(s.message)}</A> : s.detail) }, { head: "Block", num: true, by: (s) => s.block, cell: (s) => <A to={`/chain?block=${s.block}`}>{n(s.block)}</A> }, { head: "Time", num: true, by: (s) => s.ts, cell: (s) => fmtMoment(s.ts, true) },
            ]} />
          </Fold></div>}
        </Panel>
      </div>
    </>
  )
}

/** The interface is fetched only when it is opened. */
function Interface({ code }: { code: Hex }) {
  const [open, setOpen] = useState(false)
  return <details className="lk-fold" onToggle={(e) => setOpen(e.currentTarget.open)}><summary>The program’s interface</summary><div>{open && <InterfaceText code={code} />}</div></details>
}

/** The message behind this one, as a row when it was read. */
function Cause({ id }: { id: Hex }): ReactNode {
  const { data: m, error, status } = useLive<LiveMessageDetail>(`/messages/${id}`), items = useMemo(() => (m ? [m] : []), [m])
  if (m) return <Messages items={items} label="What caused it" />
  if (none(status)) return <p>It is older than the blocks read here. <A to={varaExplorer.message(id)}>{short(id)} on Vara Explorer</A></p>
  if (error) return <Unavailable what="The message behind this one" why={error} />
  return <Skeleton h={66} />
}
