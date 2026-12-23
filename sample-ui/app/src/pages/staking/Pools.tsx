import { type ReactNode } from "react"
import { Link } from "react-router"
import { Sum as Rounded, Until } from "@/components/live"
import { Meter, Panel, Skeleton, Table, Unavailable, Word, Zero } from "@/look"
import { about, n, plural, varaNumber } from "@/lib/data"
import type { Pool, Pools, Share } from "@/lib/live"
import { Sum } from "../programs/shared"
import { pct } from "../treasury/say"

/** Its owner writes the name, so the number always stands with it. */
const called = (id: number, name: string | null) => (name ? `${name} (pool ${id})` : `Pool ${id}`)
/** True when none of the validators it stands behind did any work, or when it stands behind none. */
const earnsNone = (p: Pick<Pool, "validators" | "silent">) => p.validators !== null && p.validators === p.silent
const working = (p: Pick<Pool, "validators" | "silent">) => (p.validators ?? 0) - (p.silent ?? 0)

export function poolsHead(items: Pool[]) {
  const idle = items.filter(earnsNone).length, unread = items.some((p) => p.validators === null || p.silent === null)
  return `${plural(items.reduce((a, p) => a + p.members, 0), "wallet")} put their VARA together in ${plural(items.length, "pool")}. ${unread ? "What the pools earn was not read." : idle ? `${idle === 1 ? "One of the pools earns" : `${idle} of the pools earn`} nothing right now.` : "All of them back working validators."}`
}

/** Whether a pool earns, in a sentence of its own. */
const earns = (p: Pick<Pool, "validators" | "silent">, it: string) => (p.validators === null || p.silent === null ? `What ${it} earns was not read.` : earnsNone(p) ? `${it[0].toUpperCase()}${it.slice(1)} earns nothing right now.`
  : `${working(p) === p.validators ? (p.validators === 1 ? "The one validator it backs is" : `${p.validators === 2 ? "Both" : `All ${p.validators}`} validators it backs are`) : `${working(p)} of the ${p.validators} validators it backs ${working(p) === 1 ? "is" : "are"}`} working.`)

/** One pool, for a heading. */
export const poolHead = (p: Pool) => `Pool ${p.id} holds ${about(varaNumber(p.staked))} VARA for ${plural(p.members, "wallet")}. ${earns(p, "it")}`
/** The same pool as rows of facts. */
export const poolRows = (p: Pool): [string, ReactNode][] => [["Of it staked", <Sum raw={p.staked} />], ["Members", n(p.members)], ["Keeps", `${pct(p.commission)} of the rewards`], ...(p.validators === 0 ? [["Validators it backs", "None, so it earns nothing"] as [string, ReactNode]] : []), ...(p.state === "open" ? [] : [["New members", p.state === "ending" ? "None, it is closing down" : "None"] as [string, ReactNode]])]

/** What one address has in a pool, for a heading. */
export function shareHead(s: Share, now: number) {
  if (s.staked === "0") return `This address has left its staking pool.${!s.leaving.length ? "" : s.leaving.every((x) => x.ts !== null && x.ts <= now) ? " Its VARA is ready to take out." : " Its VARA is on the way out."}`
  return `This address has ${n(varaNumber(s.staked))} VARA in a staking pool. ${earns(s, "the pool")}`
}

/** The same as rows of facts. */
export const shareRows = (s: Share, now: number): [string, ReactNode][] => [
  ...(s.staked === "0" ? [] : [["Staked in a pool", <><Sum raw={s.staked} /> <span className="block">in <Link className="lk-link" to={`/staking?of=pools&q=${s.pool}`}>{called(s.pool, s.name)}</Link>{earnsNone(s) && <>, which <Word>earns nothing now</Word></>}</span></>] as [string, ReactNode]]),
  ...(s.rewards === "0" ? [] : [["Rewards to collect", <Sum raw={s.rewards} />] as [string, ReactNode]]),
  ...s.leaving.map((x): [string, ReactNode] => (x.ts !== null && x.ts <= now ? ["Ready to take out", <Sum raw={x.amount} />] : ["On its way out", <><Sum raw={x.amount} />{x.ts !== null && <span className="block">free <Until ts={x.ts} /></span>}</>])),
]

/** Every pool: how much is in it, for how many, and whether it earns. */
export function PoolList({ read, error, q, show }: { read: Pools | null; error: string | null; q: string; show: string }) {
  const text = q.trim().toLowerCase(), most = Math.max(0, ...(read?.items ?? []).map((p) => Number(p.staked)))
  const rows = (read?.items ?? []).filter((p) => (!text || (/^\d+$/.test(text) ? p.id === Number(text) : called(p.id, p.name).toLowerCase().includes(text))) && (!show || (p.validators !== null && p.silent !== null && (show === "idle") === earnsNone(p))))
  return <Panel title="Pools" id="pools" about="Members put their VARA together, and the pool’s owner picks the validators. The owner also writes the name, so a name does not prove who runs it.">
    {!read ? error ? <Unavailable what="The staking pools" why={error} /> : <Skeleton h={700} /> : !rows.length ? <Zero>pools like that</Zero> : <Table label="Staking pools" rows={rows} rowKey={(p) => String(p.id)} sort="Members" top={text || show ? undefined : 15} cols={[
      { head: "Pool", width: "36%", by: (p) => called(p.id, p.name).toLowerCase(), cell: (p) => <span><Link to={`/address/${p.account}`}>{p.name ?? `Pool ${p.id}`}</Link><small className="block text-[14px] text-soft">{[p.name && `Pool ${p.id}`, p.state === "ending" ? "closing down" : p.state === "closed" && "takes no new members"].filter(Boolean).join(", ")}</small></span> },
      { head: "VARA in it", tip: "The total amount staked by the pool’s members.", width: "24%", wide: true, by: (p) => varaNumber(p.staked), cell: (p) => <Meter value={Number(p.staked)} most={most} width={104}><Rounded value={p.staked} /></Meter> },
      { head: "Members", num: true, by: (p) => p.members, cell: (p) => n(p.members) },
      { head: "It keeps", tip: "The share of rewards the pool keeps before paying its members.", num: true, by: (p) => p.commission, cell: (p) => pct(p.commission) },
      { head: "Working validators", tip: "How many validators earned rewards out of all those the pool backed in the last half day.", num: true, wide: true, width: "18%", by: working, cell: (p) => (p.validators === null || p.silent === null ? "Not read" : earnsNone(p) ? <Word>Earns nothing</Word> : <span>{working(p)}<i className="text-soft not-italic"> of {p.validators}</i></span>) },
    ]} />}
  </Panel>
}
