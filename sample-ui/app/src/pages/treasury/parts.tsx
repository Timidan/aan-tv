import { useMemo, type ReactNode } from "react"
import { Link } from "react-router"
import { Sum as Rounded } from "@/components/live"
import { STATES } from "@/lib/plain"
import { Party } from "@/components/between"
import { Reading } from "@/components/waiting/parts"
import { span } from "@/components/waiting/words"
import { A, Fold, Meter } from "@/look"
import { useClock } from "@/lib/freshness"
import { D, dollars as inDollars, fmtDay, handleOf, momentTip, n, sumTip, varaNumber, worth } from "@/lib/data"
import { useLive, type AddressView, type Hex, type Vote as Cast, type VotesPage } from "@/lib/live"
import type { ReferendumSummary } from "@/lib/treasury"
import { subscan, varaExplorer } from "@/lib/vara"
import { Term } from "@/components/Term"
import { END, aboutOf, endOf, near, pct, type End, type Standing } from "./say"
import "./treasury.css"

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
/** An address in the chain's kG… form as the 0x form that the rest of the site uses. Two bytes of prefix, 32 of address, two of checksum. */
export const hexOf = (a: string): Hex => (a.startsWith("0x") ? a.toLowerCase() : `0x${[...a].reduce((x, c) => x * 58n + BigInt(B58.indexOf(c)), 0n).toString(16).padStart(72, "0").slice(4, 68)}`)
export const nameOfAccount = (id: string | null) => (id ? handleOf(hexOf(id)) : null)

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** What the treasury has ready to pay, now or, when that can't be read, at the count of the day. `pool` is what it has staked, and `all` is both together, null when only the count of the day is known. */
export function useHeld(counted: string | null | undefined) {
  const account = D.chain?.treasury?.account, view = useLive<AddressView>(account ? `/address/${hexOf(account)}` : null, 120_000).data, now = view?.free ?? null, share = view?.share
  const pool = share && { staked: BigInt(share.staked), rewards: BigInt(share.rewards), leaving: share.leaving.reduce((a, x) => a + BigInt(x.amount), 0n) }
  const balance = now === null || !view!.share_read ? null : BigInt(now) + (pool ? pool.staked + pool.rewards + pool.leaving : 0n)
  return { raw: now ?? counted ?? null, now: now !== null, pool: pool ?? null, balance, all: balance === null ? null : Number(balance) / 1e12 }
}
export const NOT = <span className="text-soft" data-tip={STATES["Not recorded"]}>Not recorded</span>
export const Who = ({ id }: { id: string | null | undefined }) => (id ? <Link to={`/address/${hexOf(id)}`} className="lk-link inline-flex max-w-full align-middle"><Party id={hexOf(id)} /></Link> : NOT)
export const dollars = (v: number) => { const d = inDollars(v); return d && `about ${d}` }
/** An amount with its rough value in dollars under it. */
export const Sum = ({ raw }: { raw: string | bigint | null | undefined }) => { const v = Number(raw) / 1e12, d = dollars(v); return raw == null ? NOT : <span className="tr-sum num" data-tip={sumTip(raw)}><Rounded value={raw}>{n(v)}</Rounded>{d && <small>{d}</small>}</span> }
export const dateTip = (ts: number | null | undefined, estimate = true) => ts == null ? undefined : (estimate ? "About " : "") + momentTip(ts)
export const Block = ({ b, ts }: { b: number | null | undefined; ts?: number | null }) => (b == null ? NOT : <><Link data-tip={dateTip(ts ?? timeOf(b), ts == null)} className="lk-link num" to={`/chain?block=${b}`}>{n(b)}</Link>, on <A to={varaExplorer.block(b)}>Vara Explorer</A> or <A to={subscan.block(b)}>Subscan</A></>)

/** When a block was added, from the times the capture holds for every 100,000th block; a block after the capture is reckoned at the last pace. */
export function timeOf(block: number | null | undefined) {
  const at = D.chain?.cadence ?? [], c = block == null ? undefined : at.find((x) => block <= x.to_block) ?? at.at(-1)
  return c && block! >= at[0]!.from_block ? c.ended_at_ms - (c.to_block - block!) * c.seconds_per_block * 1000 : null
}
const year = new Date().getUTCFullYear()
export const day = (ts: number | null) => (ts === null ? null : fmtDay(ts, new Date(ts).getUTCFullYear() !== year))

/** What a kind of vote is for. The chain's own name stands beside it where the figures are. */
export const KIND: Record<string, string> = {
  root: "Anything at all", whitelisted_caller: "Changes experts checked", staking_admin: "Staking", treasurer: "Payments of any size", fellowship_admin: "Who the experts are", general_admin: "General matters",
  referendum_canceller: "Ending another vote", referendum_killer: "Ending another vote, its deposit lost", small_tipper: "Small tips", big_tipper: "Larger tips", small_spender: "Small payments", medium_spender: "Medium payments", big_spender: "Large payments",
  bridge_admin: "Settings of the bridge", bridge_pauser: "Stopping or starting the bridge",
}
const trackOf = (id: number | null | undefined) => D.chain?.governance.tracks?.find((t) => t.track_id === id)?.name ?? null
export const kindOfVote = ({ name, track_id }: { name: string | null; track_id?: number | null }) => { const t = { name: name && !/^track \d+$/i.test(name) ? name : trackOf(track_id) ?? name }; return t.name ? KIND[t.name] ?? t.name.replaceAll("_", " ") : "Not recorded" }

/** A title without what its reader sees anyway: "[Whitelisted Caller] Referendum #91: Runtime upgrade". */
/** A shortened address stays on one line. */
export const kept = (t: string) => t.replace(/…(?=[0-9a-zA-Z])/g, "\u2060…\u2060")
export const titled = (t: string | null | undefined) => (t ? kept(t.replace(/^\s*(\[[^\]]*\]\s*)?(referendum\s*#?\d+\s*[:.-]\s*)?/i, "")) : null) || null

export interface Vote extends Standing {
  title: string | null; track: string | null; about: string; raw: string | null; to: Hex | null; by: string | null; now: number; asked: number | null
  /** about when the stage it is in ends, on the votes so far */
  until: number | null
  /** in favour, of the votes for and against, and what stands behind it, of the VARA that can vote; both in %. The capture alone does not say how much can vote. */
  yes: number | null; behind: number | null
  r: ReferendumSummary | null; x: Cast | null
}
const share = (part: string, whole: bigint) => (whole > 0n ? Number(part) / Number(whole) * 100 : null)
export const decides = (v: Pick<Vote, "stage">) => v.stage === "deciding" || v.stage === "confirming"

/** Every vote as the live index read it, with what the capture adds: its title, its payment, and the vote itself while the live index is new. What the capture knows as open may have ended since, so only the live index says what is open. */
export function useVotes(known: readonly ReferendumSummary[] | undefined) {
  const cast = useLive<VotesPage>("/votes", 120_000), page = cast.data, clock = useClock()
  const votes = useMemo(() => {
    const now = Math.max(clock ?? 0, Date.parse(D.capture.boundary)), read = new Map(page?.items.map((x) => [x.index, x]))
    return [...new Set([...(known ?? []).map((r) => r.index), ...read.keys()])].sort((a, b) => b - a).map((index): Vote => {
      const x = read.get(index) ?? null, r = known?.find((y) => y.index === index) ?? null, open = x?.open ?? null, until = open?.until_ts ?? null
      const raw = x?.value ?? r?.amount_raw ?? null, to = x ? x.to : r?.beneficiary ? hexOf(r.beneficiary) : null
      const [ayes, nays] = x ? [x.ayes, x.nays] : [r?.tally?.ayes_raw, r?.tally?.nays_raw], sum = ayes != null && nays != null ? BigInt(ayes) + BigInt(nays) : null
      return {
        index, r, x, raw, to, until, now, title: titled(r?.title), track: x?.track ?? r?.track_name ?? trackOf(r?.track_id) ?? null, about: raw ? "Payments" : aboutOf(x?.calls), by: x?.who ?? r?.proposer ?? null,
        yes: sum === null ? r?.approval_pct ?? null : share(ayes!, sum), behind: x && share(x.support, BigInt(x.could_vote)), voted: sum === null ? null : sum > 0n,
        what: raw && (x?.calls?.length ?? 1) < 2 ? `pay ${worth(varaNumber(raw))}${to ? `, to ${handleOf(to)}` : ""}` : x?.words ? kept(x.words) : null,
        end: x ? (x.state === "open" ? null : endOf(x.state)) : /^(ongoing|deciding)$/.test(r!.state) ? null : endOf(r!.state), ended: x?.ended_ts ?? timeOf(r?.decided_block), asked: x?.submitted_ts ?? timeOf(r?.submitted_block),
        stage: open?.stage ?? null, passes: open?.passes ?? null, left: until !== null && until > now ? span(until - now) : null,
      }
    })
  }, [known, page, clock])
  const whole = Math.max(page?.total ?? 0, D.chain?.governance.referendum_count ?? 0, (votes[0]?.index ?? -1) + 1)
  return { votes, open: votes.filter((v) => v.stage), page, loading: cast.loading && !page, good: !!page?.ok && !cast.error, whole, complete: votes.filter((v) => v.x).length >= whole }
}
/** When the votes were read, and that the last look failed if it did. */
export const Read = ({ of: { page, good } }: { of: Pick<ReturnType<typeof useVotes>, "page" | "good"> }) => page && <Reading kinds={["referendum"]} failed={good ? [] : ["referendum"]} block={page.block} at={page.read_at} />

/** One of the two things a vote needs, in a table: its share now, and the share that is enough when the vote closes. */
export function Reaches({ v, of }: { v: Vote; of: "approval" | "support" }) {
  const need = v.x?.open?.needs_at_close?.[of], share = of === "approval" ? v.yes : v.behind
  return <span>{of === "approval" && v.voted === false ? none(v) : share === null ? "Not read" : near(share, need && need * 100)}{need !== undefined && <small className="block text-[14px] text-soft">{v.voted !== false && share !== null && share >= need * 100 ? `${pct(need * 100)} is enough` : `needs ${pct(need * 100)}`}</small>}</span>
}
/** Some take part without a side, and their VARA still stands behind the vote. */
const none = (v: Vote) => (v.behind ? "No votes for or against" : v.end ? "Nobody voted" : "No votes yet")
/** The two things a vote needs. An open vote stands beside the mark at its close, which decides; until then the mark is higher and falls every day. */
export function Needs({ v }: { v: Vote }) {
  const now = v.x?.open?.needs_now ?? null, close = v.x?.open?.needs_at_close, mark = (key: "approval" | "support") => { const a = now ? pct(now[key] * 100) : null, b = close ? pct(close[key] * 100) : null; return a && b ? <small>{a === b ? `It needs ${a}.` : <>It needs {b} at the close. To pass today it would need {a}, and less every day.</>}</small> : null }
  const behind = v.behind ?? 0, most = v.end ? 100 : Math.max(behind, (close?.support ?? 0) * 100, (now?.support ?? 0) * 100) || 100
  return <>
    <div className="tr-need"><p><b>{v.voted === false ? none(v) : v.yes === null ? "The count was not read" : `${cap(near(v.yes, close && close.approval * 100))} of the votes ${v.end ? "were" : "are"} in favour`}</b></p>{v.yes !== null && v.voted !== false && <Meter value={v.yes} of={100} whole="the votes for and against" need={close ? close.approval * 100 : undefined} />}{mark("approval")}</div>
    {v.behind !== null && <div className="tr-need mt-5"><p><b>{cap(near(behind, close && close.support * 100))} of the VARA that can vote {v.end ? "was" : "is"} <Term word="support">behind it</Term></b></p><Meter value={behind} of={most} tip={`${near(behind, close && close.support * 100)} of all VARA that can vote${close ? `\nNeeds ${pct(close.support * 100)}` : ""}`} need={close ? close.support * 100 : undefined} />{mark("support")}</div>}
  </>
}
export const Result = ({ end }: { end: End }) => <span data-tip={STATES[END[end]]}>{END[end]}</span>

export interface Amount { name: ReactNode; raw: bigint }
/** Amounts of VARA on one scale, so that a small one beside a large one looks as small as it is. */
export function Scale({ rows, label }: { rows: Amount[]; label: string }) {
  const most = Math.max(...rows.map((r) => Number(r.raw)))
  return <ul className="tr-scale" aria-label={label}>{rows.map((r, i) => <li key={i}><span>{r.name}</span><Meter value={Number(r.raw)} most={most} color="var(--pale)" /><Sum raw={r.raw} /></li>)}</ul>
}

/** What comes next for an open vote, about when. */
export const ahead = (v: Vote): Step | null => (v.until === null || !v.stage ? null : { name: v.stage === "deposit" ? "Dropped, if nobody pays its deposit" : v.stage === "preparing" ? "The decision period can begin" : "Closes", ts: v.until, when: "ahead" })

/** What stands under every page of this kind: the exact figures, and what the readings can't show. */
export const Exact = ({ children, limits }: { children: ReactNode; limits: string[] }) => <div className="mt-6"><Fold summary="All figures and sources">{children}{limits.length > 0 && <ul className="lk-note mt-4 grid list-disc gap-1 pl-5">{limits.map((l) => <li key={l}>{l}</li>)}</ul>}</Fold></div>

export interface Step { name: ReactNode; ts?: number | null; estimated?: boolean; block?: number | null; when?: "now" | "ahead" }
/** The dates of one thing in order; a date that lies ahead is an estimate. */
export const Steps = ({ rows }: { rows: (Step | false | null | undefined)[] }) => <ol className="tr-steps">{rows.filter((s) => !!s).map((s, i) => <li key={i} data-now={s.when === "now" || undefined} data-ahead={s.when === "ahead" || undefined}><span data-tip={typeof s.name === "string" ? STATES[cap(s.name)] : undefined}>{s.name}</span><span className="num" data-tip={dateTip(s.ts, s.when === "ahead" || !!s.estimated)}>{s.ts != null ? `${s.when === "ahead" ? "about " : ""}${day(s.ts)}` : s.block != null ? <A to={`/chain?block=${s.block}`}>block {n(s.block)}</A> : "not recorded"}</span></li>)}</ol>
