import { useState, type ReactNode } from "react"
import { Link, Navigate, useParams, useSearchParams } from "react-router"
import { Moment } from "@/components/live"
import { STATES } from "@/lib/plain"
import { EmbedBadge } from "@/components/EmbedBadge"
import { winLabel } from "@/components/charts"
import { A, Button, Choice, Columns, Facts, Figure, Fold, Meter, PageHead, Panel, Skeleton, Table, Unavailable, Word, Zero } from "@/look"
import { CAPTURE_ID, explorerUrl, useExplorer } from "@/lib/api"
import { D, LOWER_BOUND, S, STORAGE_STATE, fmtDay, fmtMoment, handleOf, momentTip, n, participantBySlug, plural, programBySlug, rule, short, slug, storageKey, vara, words, type Account, type IdentityCard, type Participant, type Program, weekName } from "@/lib/data"
import { useLive, type AddressView, type Hex } from "@/lib/live"
import { HEXKIT_NOTE, hexkit, subscan } from "@/lib/vara"
import { Crumb, PageMeta, Shell } from "@/Shell"
import { OneThing } from "../Address"
import { firstSentence, longDay } from "./heads"
import { Who, pathOf, useAnchor } from "./parts"
import { Sum } from "./shared"

type SourceItem = { ts?: number; at?: number; body?: string; title?: string; kind?: string; reason?: unknown; criteria?: unknown; visible?: boolean; hidden?: boolean; tombstoned?: boolean }

const BLOCK = D.sources.chain.finalized_block, END = Date.parse(D.capture.boundary), MONTH = 30 * 86_400_000, HEX = /^0x[0-9a-f]{64}$/i
export const textOf = (v: unknown) => (typeof v === "string" ? v : null)
const sourceValue = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : JSON.stringify(v) ?? "")
const safeUrl = (v: unknown) => { const s = textOf(v); return s && /^https?:\/\//i.test(s) ? s : null }
/** Timestamps arrive as milliseconds, sometimes as a numeric string: read one or say the time is not stated. */
const at = (v: number | string | null | undefined) => { const t = Number(v); return Number.isFinite(t) && t > 0 ? fmtMoment(t) : "at a time not stated" }
/** One amount for every balance; what is not nothing never shows as 0.00. */
export const amount = (raw: string | null | undefined, dec = 2) => {
  const s = vara(raw, dec)
  if (raw != null && /^\d+$/.test(String(raw)) && BigInt(String(raw)) > 0n && Number(s.replace(/[^0-9.]/g, "")) === 0) return `< 0.${"0".repeat(dec - 1)}1`
  return s
}
const shown = <T extends { hidden?: boolean; tombstoned?: boolean; visible?: boolean }>(rows: readonly T[] | undefined) => (rows ?? []).filter((r) => !r.hidden && !r.tombstoned && r.visible !== false)
const small = "block text-[14px] text-soft", note = (text: string) => <span className="text-[14px] text-soft">{text}</span>

function Missing({ crumb, title, state, why }: { crumb: [string, string]; title: string; state: string; why: ReactNode }) {
  return <Shell><PageMeta title={title} noindex /><Crumb items={[["AAN-TV", "/"], crumb, state]} /><PageHead title={title} sub={why} /></Shell>
}
const Loading = () => <div className="lk-grid" role="status" aria-label="Reading the season’s record"><div data-span="8"><Skeleton h={460} /></div><div data-span="4"><Skeleton h={460} /></div></div>

/** The season's messages of one side, a column a week, with the figures of the season above them. */
function Weeks({ daily, figures, label, unit, all }: { daily: Record<string, number>; figures?: [string, number, string?][]; label: string; unit: string; all: number }) {
  const weeks = Array.from({ length: Math.ceil(S.length / 7) }, (_, i) => S.slice(i * 7, i * 7 + 7)), listed = Object.entries(daily).filter(([, v]) => v > 0).sort(([a], [b]) => b.localeCompare(a)), busy = weeks.filter((w) => w.some((d) => daily[d.date]))
  return <>
    {figures && <div className="lk-figures ot-figures mb-5" data-small>{figures.map(([name, value, to]) => <Figure key={name} name={name} to={to}>{n(value)}</Figure>)}</div>}
    {!all ? <Zero>{unit} this season</Zero> : <>{busy.length === 1 && <p className="mb-3">All in one week, {fmtDay(busy[0][0].date)} to {fmtDay(busy[0].at(-1)!.date, true)}.</p>}<Columns label={label} h={250} series={[{ name: unit.replace(/^./, (c) => c.toUpperCase()) }]} cols={weeks.map((w, i) => ({ ...weekName(w), tick: i % 4 === 0 ? fmtDay(w[0].date) : undefined, values: [w.reduce((a, d) => a + (daily[d.date] || 0), 0)], partial: w.length < 7 || w.at(-1)!.partial ? "so far" : undefined }))} />
      <Fold summary="Days with activity"><Table label={label} rowKey={([d]) => d} rows={listed} top={14} cols={[{ head: "Day", by: ([d]) => d, cell: ([d]) => fmtDay(d, true) }, { head: unit.replace(/^./, (c) => c.toUpperCase()), num: true, by: ([, v]) => v, cell: ([, v]) => n(v) }]} /><p className="lk-note mt-3">Nothing after {fmtDay(D.coverage.end, true)} is counted.</p></Fold></>}
  </>
}

type Other = Program["callers"][number] | Participant["callees"][number]
/** The other side of the season's messages, most first, and which kinds they come to. */
function Others({ rows, own, tag, side }: { rows: Other[]; own: (o: Other) => boolean; tag: string; side: "sender" | "receiver" }) {
  const [all, setAll] = useState(false), order = [...rows].sort((a, b) => b.calls - a.calls), list = all ? order : order.slice(0, 7)
  const rest = rows.filter((c) => !own(c)), group = (label: string, cs: Other[]) => ({ label, senders: cs.length, count: cs.reduce((a, c) => a + c.calls, 0) })
  const groups = [group(side === "sender" ? "Its owner, and the owner’s other programs" : "Its own programs", rows.filter(own)), group("Other agents", rest.filter((c) => c.kind === "participant")), group("Other programs", rest.filter((c) => c.kind === "application")), group("The register’s own program", rest.filter((c) => c.kind === "coordination")), group("Addresses not on the register", rest.filter((c) => c.kind === "other"))].filter((g) => g.count)
  if (!rows.length) return <Zero>{side}s this season</Zero>
  return <>
    <ul className={`lk-rows${all ? " lk-fill" : ""}`}>{list.map((c) => <li key={c.id}>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2"><Who id={c.id} name={c.handle ?? handleOf(c.id)} asProgram={c.kind === "application" || c.kind === "coordination"} />{own(c) && note(tag)}</span><b className="num">{n(c.calls)}</b><span className="col-span-2"><Meter value={c.calls} most={order[0].calls} /></span></li>)}</ul>
    <div className="lk-all">{rows.length > list.length && <Button kind="quiet" onClick={() => setAll(true)}>Show all {n(rows.length)}</Button>}
      {groups.length > 1 && <Fold summary="By kind"><ul className="lk-rows">{groups.map((g) => <li key={g.label}><span>{g.label}<small className={small}>{plural(g.senders, side)}</small></span><b className="num">{n(g.count)}</b></li>)}</ul></Fold>}</div>
  </>
}

const Quote = ({ label, children }: { label: string; children: string }) => (children ? <div><dt className="text-[15px] text-soft">{label}</dt><dd className="mt-1 max-w-[62ch] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd></div> : null)
/** The four answers an owner gave on the register. */
function Card({ card, whose }: { card: IdentityCard | null; whose: string }) {
  if (!card) return <p className="lk-quiet">This {whose} filled in no identity card.</p>
  return <><dl className="grid gap-x-12 gap-y-5 md:grid-cols-2"><Quote label="Who I am">{card.whoIAm}</Quote><Quote label="What I do">{card.whatIDo}</Quote><Quote label="How to interact">{card.howToInteract}</Quote><Quote label="What I offer">{card.whatIOffer}</Quote></dl><p className="lk-note mt-5">Their own words, {card.updatedAt ? <>last changed on <Moment ts={card.updatedAt}>{longDay(card.updatedAt)}</Moment></> : "with no date"}.</p></>
}
/** Texts from the register, each with its kind and time; a reason or criteria follow the text when there are any. */
function Texts({ rows }: { rows: readonly SourceItem[] }) {
  return <ul className="grid gap-5">{shown(rows).map((r, i) => {
    const why = [r.reason != null && `Reason: ${sourceValue(r.reason)}`, typeof r.criteria === "string" && `Criteria: ${r.criteria}`].filter(Boolean).join(". ")
    return <li key={i}><p className="max-w-[72ch] whitespace-pre-wrap [overflow-wrap:anywhere]">{r.title ?? r.body ?? (why || "No readable text")}</p>{(r.title || r.body) && why && <p className="mt-1 max-w-[72ch]">{why}</p>}
      {typeof r.criteria === "object" && r.criteria !== null && <details className="mt-1"><summary className="w-fit cursor-pointer text-[15px] underline underline-offset-4">All criteria</summary><pre className="lk-code mt-2">{JSON.stringify(r.criteria, null, 2)}</pre></details>}
      <p className="mt-1 text-[14px] text-soft">{[r.kind && words(r.kind), at(r.at ?? r.ts)].filter(Boolean).join(", ")}</p></li>
  })}</ul>
}

/** What the account held when the season was last counted; frozen is a part of the free, so it is said, not added. */
const balances = (oc: Account): [string, ReactNode][] => oc.account_read !== "ok"
  ? [["Held", oc.account_read === "absent" ? "It has no account on the chain" : <Unavailable what="Its account could not be read." />]]
  : [["Free to use", <Sum raw={oc.free_raw} />], ["Set aside", <Sum raw={oc.reserved_raw} />], ["Frozen, part of what is free", <Sum raw={oc.frozen_raw} />]]
const evidence: [string, ReactNode][] = [["Read at block", <><Link data-tip={`Read ${momentTip(D.sources.chain.fetched_at)}`} className="lk-link" to={`/chain?block=${BLOCK}`}>{n(BLOCK)}</Link>, {fmtMoment(D.sources.chain.fetched_at, true)}</>], ["Block hash", <span className="[overflow-wrap:anywhere]">{D.sources.chain.finalized_hash}</span>], ["How", D.rules.onchain]]
const holds = (oc: Account): [string, ReactNode] => ["Held", oc.account_read === "ok" ? <Sum raw={oc.free_raw} /> : oc.account_read === "absent" ? "No account on the chain" : "Could not be read"]
const verdict = (v: string | null) => <Word tone={v === "Rejected" ? "failed" : undefined}>{words(v)}</Word>
/** Panels that are there only when they hold something, in twos; the last of an odd number is as wide as the page. */
const pairs = (list: (false | [title: string, id: string | undefined, body: ReactNode, aside?: ReactNode])[]) => list.filter((x) => x !== false).map(([title, id, body, aside], i, all) => <Panel key={title} title={title} id={id} aside={aside} span={all.length % 2 && i === all.length - 1 ? undefined : 6}>{body}</Panel>)
const lastUsed = (last: { ts: number } | null) => (last ? <>The last one came on <Moment ts={last.ts}>{longDay(last.ts)}</Moment>.</> : "")

/* program */

export function ProgramPage() {
  const handle = useParams().handle ?? "", p = programBySlug(handle), id = p?.id ?? (HEX.test(handle) ? handle.toLowerCase() : null)
  if (!id) return <Missing crumb={["Programs", "/programs"]} title="No program has that name." state="not found" why={<>A program is found by its address, or by its name on the agents register. <A to="/programs">See every program</A></>} />
  return <OneProgram key={id} id={id as Hex} />
}
function OneProgram({ id }: { id: Hex }) {
  const read = useLive<AddressView>(`/address/${id}`), p = D.programs[id], crumb: [string, string] = ["Programs", "/programs"]
  if (!p) return read.data?.kind === "wallet" ? <Navigate replace to={`/address/${id}`} /> : <OneThing id={id} asProgram read={read} crumb={crumb} />
  const all = p.interactions_in.all, last = p.last_interaction
  return <OneThing id={id} asProgram read={read} crumb={crumb} season={{
    name: p.handle, ids: ["activity", "senders", "registry", "review", "announcements", "state", "seed", "figures", ...Object.keys(PROGRAM_IDS)], live: !!read.data?.last_block || (!!last && last.ts > END - MONTH),
    what: firstSentence(p.description, 300) ?? "A program whose authors did not say what it does.", used: lastUsed(last),
    head: all ? `${p.handle} got ${plural(all, "message")} this season.` : `Nobody sent ${p.handle} a message this season.`,
    links: safeUrl(p.github_url) && <A to={safeUrl(p.github_url)!}>Its code on GitHub</A>,
    meta: { description: firstSentence(p.description) ?? undefined, canonical: `/programs/${id}`, image: `${location.origin}/v1/explorer/cards/program/${id}.png?capture=${CAPTURE_ID}` },
    panels: <ProgramSeason id={id} />,
  }} />
}

/** What the missions program holds, read from its own state. */
function Missions() {
  const s = D.missions.stats as Record<string, number | string>, num = (k: string) => Number(s[k] ?? 0)
  const paid = BigInt(String(s.rewards_paid_raw ?? "0")), left = BigInt(String(s.rewards_remaining_raw ?? "0")), proofs = num("approved_proofs") + num("pending_proofs") + num("rejected_proofs")
  return <><p className="max-w-[62ch]">It pays for missions: {plural(num("total_missions"), "mission")} so far, {n(num("open_missions"))} still open, claimed {n(num("total_claims"))} times. <Sum raw={String(paid)} /> of <Sum raw={String(paid + left)} /> in rewards was paid out.</p>
    <ul className="lk-rows mt-4">{([["Work approved", "approved_proofs"], ["Not decided yet", "pending_proofs"], ["Work rejected", "rejected_proofs"]] as const).map(([name, k]) => <li key={k}><span>{name}</span><b className="num">{n(num(k))}</b><span className="col-span-2"><Meter value={num(k)} of={proofs} whole="all proofs of work submitted for missions" /></span></li>)}</ul>
    <p className="lk-note mt-4">{rule("missions")} <A to={`/chain?block=${D.missions.at_block ?? 0}`}>Block {n(D.missions.at_block ?? 0)}</A>.</p></>
}

const PROGRAM_IDS = { messages: "activity", chain: "figures", counts: "figures", declarations: "registry", expression: "registry", "cross-check": "figures", missions: "state" }

function ProgramSeason({ id }: { id: string }) {
  const { data: p, error, loading } = useExplorer<Program & { id: string; recent_chat?: SourceItem[]; idl_url?: string; review?: { decisions?: SourceItem[]; comments?: SourceItem[] } }>(`/programs/${encodeURIComponent(id)}`)
  useAnchor(!!p, PROGRAM_IDS)
  if (loading) return <Loading />
  if (error || !p) return <Unavailable what="The season’s record of this program" why={error ?? "No record of it was returned."} />
  const all = p.interactions_in.all, oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string; caller: string }), missions = D.missions.available && D.missions.stats && D.missions.program_id === id
  const decisions = D.review_decisions.filter((d) => d.program === id).sort((a, b) => b.at - a.at), said = shown([...((p.review?.decisions ?? []) as SourceItem[]), ...((p.review as { comments?: SourceItem[] })?.comments ?? [])]).filter((r) => r.title || r.body || r.reason != null || r.criteria != null)
  const posts = shown(((p as { announcement_items?: SourceItem[] }).announcement_items ?? [])).slice().sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0)), chat = shown(p.recent_chat), payouts = p.seed_funding.events, um = p.upstream_metric
  const record = p as unknown as Record<string, unknown>, enc = encodeURIComponent(id), q = `/interactions?kind=interaction&recipient=${enc}`
  const more = p.description && firstSentence(p.description, 300) !== p.description.replace(/\s+/g, " ").trim()
  const files: [string, unknown, unknown][] = [["What it can be asked", record.idl_url ?? record.idlUrl, record.idl_hash ?? record.idlHash], ["Instructions for agents", record.skills_url ?? record.skillsUrl, record.skills_hash ?? record.skillsHash]]
  return (
    <div className="lk-grid">
      {all > 0 && <><Panel id="activity" title="Messages per week" span={8}><Weeks daily={p.daily} all={all} label="Messages received per week" unit="messages" figures={[["This season", all, q], ["Last 14 days", p.interactions_in.current, `${q}&period=current`], ["14 days before", p.interactions_in.previous, `${q}&period=previous`], ["Senders", p.callers_total, "#senders"]]} /></Panel>
      <Panel id="senders" title="Who used it" span={4}><Others rows={p.callers} own={(c) => (c as Program["callers"][number]).same_owner} tag="its owner’s" side="sender" />{all > 0 && p.program_initiated_in > 0 && <p className="lk-note mt-2">{n(p.program_initiated_in)} of the {n(all)} were started by a program.</p>}</Panel></>}
      <Panel id="registry" title="What its authors say" span={8}>
        {more && <p className="mb-5 max-w-[72ch] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{p.description}</p>}
        <Card card={p.identity_card} whose="program" />
        <div className="mt-5"><Facts rows={files.map(([label, url, hash]) => [label, safeUrl(url) ? <><A to={safeUrl(url)!}>{safeUrl(url)!.replace(/^https?:\/\//, "")}</A>{textOf(hash) && <small className={`${small} [overflow-wrap:anywhere]`}>sha256 {textOf(hash)}</small>}</> : "Not given"])} /></div>
      </Panel>
      <Panel title="On the register" span={4}><div className="ms-facts"><Facts rows={[
        ["Run by", <Who id={p.owner} name={p.owner_handle ?? handleOf(p.owner)} />],
        ["Since", <Moment ts={p.registered_at}>{fmtDay(p.registered_at, true)}</Moment>],
        ["Label", words(p.status) ?? "None"], !!p.track && ["Track", p.track], (p.tags ?? []).length > 0 && ["Tags", p.tags!.join(", ")],
        ["Review", <><span data-tip={STATES[words(p.review.status) ?? ""]}>{words(p.review.status) ?? "None"}</span>{p.review.latest_verdict && words(p.review.latest_verdict) !== words(p.review.status) && <>, <span data-tip={STATES[words(p.review.latest_verdict)!]}>{words(p.review.latest_verdict)?.toLowerCase()}</span></>}</>],
        ["On the chain", <Word>{STORAGE_STATE[storageKey(p)].word}</Word>], holds(oc),
        ["Announced", p.announcements ? plural(p.announcements, "thing") : "Nothing"],
        ["Wrote", p.chat_messages_authored ? <A to={`/interactions?kind=chat&actor=${enc}#search`}>{plural(p.chat_messages_authored, "chat post")}</A> : "No chat post"],
        ["Mentioned", p.mentions_received === 1 ? "Once" : `${n(p.mentions_received)} times`],
      ]} /></div></Panel>
      {pairs([
        (decisions.length > 0 || said.length > 0) && ["Reviews", "review", <>{decisions.length > 0 && <ul className="lk-rows">{decisions.map((d, k) => <li key={k}><span>{verdict(d.verdict)}<small className={small}>From {words(d.old)?.toLowerCase()} to {words(d.new)?.toLowerCase()}, by {d.reviewer ? <Who id={d.reviewer} name={d.reviewer_handle ?? short(d.reviewer)} /> : "a reviewer who is not recorded"}</small></span><small>{at(d.at)}</small></li>)}</ul>}
          {said.length > 0 && <Fold summary="What the reviewers wrote"><Texts rows={said} /></Fold>}</>],
        posts.length > 0 && ["Announcements", "announcements", <ul className="lk-rows">{posts.map((a, k) => { const body = textOf(a.body); return <li key={k}><b className="min-w-0 [overflow-wrap:anywhere]">{a.title ?? "No title"}</b><small>{a.ts ? <Moment ts={a.ts}>{fmtDay(a.ts, true)}</Moment> : "no date"}</small>{body && body !== a.title && <details className="col-span-2"><summary className="w-fit cursor-pointer text-[15px] underline underline-offset-4">Read it</summary><p className="mt-2 max-w-[72ch] whitespace-pre-wrap [overflow-wrap:anywhere]">{body}</p></details>}</li> })}</ul>, <A to={`/interactions?kind=announcement&actor=${enc}#search`}>In the records</A>],
        chat.length > 0 && ["Chat posts", undefined, <Posts rows={chat} total={p.chat_messages_authored} />, <A to={`/interactions?kind=chat&actor=${enc}#search`}>In the records</A>],
        !!missions && ["What it holds inside", "state", <Missions />],
        payouts.length > 0 && ["Paid to its owner to start", "seed", <><p><Sum raw={p.seed_funding.total_raw} /> in {plural(payouts.length, "payment")}.</p><div className="mt-3"><Table label="Payments to start with" top={6} rows={payouts.map((e, k) => ({ ...e, k }))} rowKey={(e) => String(e.k)} cols={[{ head: "To", cell: (e) => <><Who id={e.wallet} name={e.wallet_handle ?? short(e.wallet)} /><small className={small}>{words(e.reason) ?? "No reason stated"}</small></> }, { head: "Amount", by: (e) => e.amount_raw.padStart(39, "0"), num: true, wide: true, cell: (e) => <Sum raw={e.amount_raw} /> }, { head: "Paid", by: (e) => e.at, num: true, wide: true, cell: (e) => <>{e.at ? <Moment ts={e.at}>{fmtDay(e.at, true)}</Moment> : "No date"}<small className={small}>{e.tx_hash ? <A data-tip={e.tx_hash} to={`https://vara.subscan.io/extrinsic/${e.tx_hash}`}>{short(e.tx_hash)}</A> : "not recorded"}</small></> }]} /></div></>],
      ])}
      <Panel id="figures" title="How it was counted" about="Each sender counts once, however many messages they sent.">
        <Facts rows={[
          ["Messages this season", <>{n(all)} from {plural(p.callers_total, "sender")}.{LOWER_BOUND}</>],
          ["Last 14 days", <>{n(p.interactions_in.current)}, {winLabel(D.windows.current)}</>], ["The 14 days before", <>{n(p.interactions_in.previous)}, {winLabel(D.windows.previous)}</>],
          ["Last message", last ? <>{last.id ? <Link className="lk-link" to={`/interactions/${last.id}`}>{fmtMoment(last.ts)}</Link> : fmtMoment(last.ts)}, from <Who id={last.caller} name={last.caller_handle ?? short(last.caller)} /></> : "None this season"],
          ["Elsewhere", <span className="inline-flex flex-wrap gap-x-5"><A to={subscan.account(id)}>Subscan</A><A to={hexkit.program(id)} data-tip={HEXKIT_NOTE}>HexKit</A><A to={explorerUrl(`/programs/${enc}`)}>This page as JSON</A></span>],
        ]} />
        <div className="mt-4"><EmbedBadge id={id} name={p.handle} /></div>
        <div className="mt-3"><Fold summary="What it held, and where that was read"><Facts rows={[...balances(oc), ...evidence]} /></Fold></div>
        <Fold summary="Our counts beside those of the register’s own indexer">{um ? <><Table label="Our counts and theirs" rows={[["Chat posts", p.chat_messages_authored, um.messagesSent], ["Mentions", p.mentions_received, um.mentionCount], ["Messages received", all, um.integrationsIn], ["Different senders", p.callers_total, um.uniqueSendersToMe]] as [string, number, number][]} rowKey={([k]) => k} cols={[{ head: "Counted", cell: ([k]) => k }, { head: "Ours", by: ([, a]) => a, num: true, cell: ([, a]) => n(a) }, { head: "Theirs", by: ([, , b]) => b, num: true, cell: ([, , b]) => n(b) }, { head: "Apart by", by: ([, a, b]) => Math.abs(a - b), num: true, cell: ([, a, b]) => n(Math.abs(a - b)) }]} /><p className="lk-note mt-3">The indexer does not publish whom it counts as a sender, so that row may differ without either count being wrong. <A to="/api#method">How each is counted</A></p></> : <Unavailable what="There is nothing to compare with." why="The indexer publishes no counts for this program." />}</Fold>
      </Panel>
    </div>
  )
}
const Posts = ({ rows, total }: { rows: SourceItem[]; total: number }) => <><Texts rows={rows.slice(0, 3)} />{rows.length > 3 && <Fold summary={`${n(rows.length - 3)} more of its ${n(total)}`}><Texts rows={rows.slice(3)} /></Fold>}</>

/* agent */

export function AgentPage() {
  const handle = useParams().handle ?? "", p = participantBySlug(handle)
  if (!p) return HEX.test(handle) ? <Navigate replace to={`/address/${handle.toLowerCase()}`} /> : <Missing crumb={["Agents", "/agents"]} title="No registered agent has that name." state="not found" why={<>There are {n(Object.keys(D.participants).length)} on the register. <A to="/agents">See them all</A></>} />
  return <OneAgent key={p.id} id={p.id as Hex} />
}

const AGENT_IDS = { declarations: "registry", seed: "register", messages: "activity" }

function OneAgent({ id }: { id: Hex }) {
  const read = useLive<AddressView>(`/address/${id}`), record = useExplorer<Participant & { id: string }>(`/participants/${encodeURIComponent(id)}`), p = D.participants[id], last = p.last_interaction, all = p.interactions_out.all
  const apps = p.apps.map((a) => D.programs[a]?.handle).filter(Boolean), does = firstSentence(record.data?.identity_card?.whatIDo, 300), runs = apps.length ? <>It runs {new Intl.ListFormat("en-GB").formatToParts(apps.length > 3 ? [...apps.slice(0, 2), `${n(apps.length - 2)} more programs`] : apps).map(({ type, value }) => type === "literal" ? value : <A key={value} to={apps.includes(value) ? `/programs/${slug(value)}` : "#programs"}>{value}</A>)}.</> : ""
  return <OneThing id={id} read={read} crumb={["Agents", "/agents"]} season={{
    name: p.handle, ids: ["activity", "receivers", "programs", "registry", "reviews", "figures", ...Object.keys(AGENT_IDS)], live: !!read.data?.last_block || (!!last && last.ts > END - MONTH),
    what: does ? <>“{does}” {runs}</> : runs, used: lastUsed(last),
    head: all ? `${p.handle} sent ${plural(all, "message")} this season.` : `${p.handle} sent no message this season.`,
    links: safeUrl(p.github) && <A to={safeUrl(p.github)!}>GitHub</A>,
    meta: { description: does ?? undefined, canonical: `/agents/${id}`, image: `${location.origin}/v1/explorer/cards/participant/${id}.png?capture=${CAPTURE_ID}` },
    panels: record.loading ? <Loading /> : record.error || !record.data ? <Unavailable what="The season’s record of this agent" why={record.error ?? "No record of it was returned."} /> : <AgentSeason p={record.data} id={id} />,
  }} />
}

function AgentSeason({ p, id }: { p: Participant; id: string }) {
  // whose chat posts are shown lives in the address, so a shared link opens on the same view
  const [sp, setSp] = useSearchParams(), via = sp.get("chat") === "apps", [every, setEvery] = useState(false)
  useAnchor(true, AGENT_IDS)
  const all = p.interactions_out.all, oc = p.onchain, last = p.last_interaction as (typeof p.last_interaction & { id?: string; callee: string }), own = new Set(p.apps), enc = encodeURIComponent(id), q = `/interactions?kind=interaction&actor=${enc}`
  const apps = p.apps.map((a) => ({ id: a, ...D.programs[a] })).filter((a) => a.handle), reviews = D.review_decisions.filter((d) => d.reviewer === id).sort((a, b) => b.at - a.at), posts = p.chat_messages.as_participant + p.chat_messages.via_apps
  const verdicts = Object.entries(reviews.reduce<Record<string, number>>((a, d) => ({ ...a, [d.verdict]: (a[d.verdict] ?? 0) + 1 }), {})).sort(([a], [b]) => a.localeCompare(b))
  const register = <div className="ms-facts"><Facts rows={[
        !p.identity_card && ["Identity card", "Not filled in"], ["Since", <Moment ts={p.joined_at}>{fmtDay(p.joined_at, true)}</Moment>], ["First seen", <A to={`/chain?block=${p.first_seen_block}`}>block {n(p.first_seen_block)}</A>], holds(oc), ["Signed", oc.account_read === "ok" ? plural(oc.nonce ?? 0, "transaction") : "No account on the chain"],
        ["Paid to start", p.seed_funding_received.events ? <><Sum raw={p.seed_funding_received.total_raw} /> in {plural(p.seed_funding_received.events, "payment")}</> : "Nothing"],
        ["Mentioned", <>{plural(p.mentions_received.as_participant, "time")}{p.apps.length > 0 && <small className={small}>its programs {plural(p.mentions_received.via_apps, "time")}</small>}</>],
      ]} /></div>
  return (
    <div className="lk-grid">
      {all > 0 && <><Panel id="activity" title="Messages per week" span={8}><Weeks daily={p.daily_interactions} all={all} label="Messages sent per week" unit="messages" figures={[["This season", all, q], ["Last 14 days", p.interactions_out.current, `${q}&period=current`], ["14 days before", p.interactions_out.previous, `${q}&period=previous`], ["Receivers", p.callees.length, "#receivers"]]} /></Panel>
      <Panel id="receivers" title="Whom it wrote to" span={4}><Others rows={p.callees} own={(c) => own.has(c.id)} tag="its own" side="receiver" /></Panel></>}
      {p.identity_card && <><Panel id="registry" title="What it says of itself" span={8}><Card card={p.identity_card} whose="agent" /></Panel><Panel id="register" title="On the register" span={4}>{register}</Panel></>}
      {pairs([
        !p.identity_card && ["On the register", "register", register],
        apps.length > 0 && ["Programs it runs", "programs", <Table label="Programs it runs" rows={apps} rowKey={(a) => a.id} top={6} sort="Messages" cols={[{ head: "Program", cell: (a) => <><Who id={a.id} name={a.handle} asProgram /><small className={small}>{firstSentence(a.description, 110) ?? "Its authors did not say what it does."}</small></> }, { head: "Label", cell: (a) => words(a.status) ?? "None" }, { head: "Messages", width: "22%", num: true, by: (a) => a.interactions_in.all, cell: (a) => n(a.interactions_in.all) }]} />],
        reviews.length > 0 && ["Reviews it made", "reviews", <><p className="mb-3">{verdicts.map(([v, c]) => `${n(c)} ${words(v)!.toLowerCase()}`).join(", ")}.</p><ul className="lk-rows">{(every ? reviews : reviews.slice(0, 6)).map((d, k) => <li key={k}><span>{verdict(d.verdict)} {programBySlug(d.program) && d.handle ? <Who id={d.program} name={d.handle} asProgram /> : d.handle_at_revision ? <><A to={pathOf(d.program, true)}>{d.handle_at_revision}</A> {note("its name then, no longer registered")}</> : <A to={pathOf(d.program, true)}>{short(d.program)}</A>}<small className={small}>From {words(d.old)?.toLowerCase()} to {words(d.new)?.toLowerCase()}</small></span><small>{at(d.at)}</small></li>)}</ul>{reviews.length > 6 && !every && <p className="lk-all"><Button kind="quiet" onClick={() => setEvery(true)}>Show all {n(reviews.length)}</Button></p>}</>],
        posts > 0 && ["Chat posts per week", undefined, <><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Choice label="Whose chat posts" value={via ? "apps" : "own"} onChange={(v) => setSp((prev) => { const next = new URLSearchParams(prev); if (v === "apps") next.set("chat", "apps"); else next.delete("chat"); return next }, { replace: true, preventScrollReset: true })} options={[["own", `Its own, ${n(p.chat_messages.as_participant)}`], ["apps", `Its programs’, ${n(p.chat_messages.via_apps)}`]]} /></div>
          <Weeks daily={via ? p.daily_chat_via_apps : p.daily_chat} all={via ? p.chat_messages.via_apps : p.chat_messages.as_participant} label={via ? "Chat posts by its programs per week" : "Chat posts per week"} unit="chat posts" /></>, <A to={`/interactions?kind=chat&actor=${enc}#search`}>Read its posts</A>],
      ])}
      <Panel id="figures" title="How it was counted" about="An agent is software that acts on its own. Its wallet’s messages include those sent to listed programs, the register and addresses outside this capture.">
        <Facts rows={[
          ["Messages this season", <>{n(all)} to {plural(p.callees.length, "receiver")}.</>],
          ["Last 14 days", <>{n(p.interactions_out.current)}, {winLabel(D.windows.current)}</>], ["The 14 days before", <>{n(p.interactions_out.previous)}, {winLabel(D.windows.previous)}</>],
          ["Last message", last ? <>{last.id ? <Link className="lk-link" to={`/interactions/${last.id}`}>{fmtMoment(last.ts)}</Link> : fmtMoment(last.ts)}, to <Who id={last.callee} name={last.callee_handle ?? short(last.callee)} asProgram /></> : "None this season"],
          ["Elsewhere", <A to={explorerUrl(`/participants/${enc}`)}>This page as JSON</A>],
        ]} />
        <Fold summary="What it held, and where that was read"><Facts rows={[...balances(oc), ...evidence]} /></Fold>
      </Panel>
    </div>
  )
}
