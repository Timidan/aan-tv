import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react"
import { Link, useNavigate } from "react-router"
import { Pause, Play } from "@phosphor-icons/react"
import { Num, Until } from "./live"
import { Pattern } from "./Pattern"
import { Term } from "./Term"
import { Columns, Figure, Panel, Skeleton } from "@/look"
import { momentTip, n, plural, short } from "@/lib/data"
import { setStill, useRound, useStill, useTold, type Maker, type Round } from "@/lib/heart"
import type { Hex, Turn } from "@/lib/live-types"
import "./tape.css"

const SHOWN = 14, HALF_DAY = 43_200_000
const nameOf = (makers: Round["makers"], id: Hex | null) => (id ? makers.get(id)?.name ?? short(id) : "Not known")
/** A name on one line. What is cut goes from the middle, because many validators differ only in the number at the end. */
const Name = ({ children: s }: { children: string }) => (s.length > 12 ? <span className="nm"><span>{s.slice(0, -3)}</span><span>{s.slice(-3)}</span></span> : s)
/** The newest blocks, which stand still while they are pointed at or used by keyboard. */
function useHeld() {
  const now = useRound(), [held, hold] = useState<Round | null>(null)
  return [held ?? now, { onPointerEnter: () => hold(now), onPointerLeave: () => hold(null), onFocus: () => hold((h) => h ?? now), onBlur: (e: FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget)) { hold(null); e.currentTarget.scrollLeft = 0 } } }] as const
}
/** How long a block takes just now, by those in the row. */
const paceOf = (blocks: Turn[]) => { const a = blocks[0], b = blocks.at(-1); return a && b && b.block > a.block ? (b.ts - a.ts) / (b.block - a.block) : 3000 }

function Block({ b, name, first }: { b: Turn; name: string; first: boolean }) {
  const held = b.transactions ? plural(b.transactions, "transaction") : "Nothing in it"
  return (
    <Link to={`/chain?block=${b.block}`} tabIndex={first ? 0 : -1} data-used={b.transactions > 0 || undefined} aria-label={`Block ${n(b.block)}, made by ${name}. ${held}.`} data-tip={`Block ${n(b.block)}\nMade by ${name}\n${held}\n${momentTip(b.ts)}`}>
      <b>{b.by && <Pattern id={b.by} size={13} />}<Name>{name}</Name></b>
      <span>{n(b.block)}{b.transactions > 0 && <i>{Array.from({ length: Math.min(b.transactions, 5) }, (_, k) => <i key={k} />)}</i>}</span>
    </Link>
  )
}

/** The newest blocks along the top of every dashboard. A new one comes in every three seconds and moves the others on. The row waits while it is pointed at or used by keyboard. */
export function Tape() {
  const [{ blocks, makers }, stand] = useHeld(), now = useRound(), still = useStill()
  const row = useRef<HTMLOListElement>(null), newest = blocks.at(-1)?.block ?? 0, was = useRef(0), [late, setLate] = useState(false)
  useLayoutEffect(() => {
    const came = was.current ? newest - was.current : 0, cell = row.current?.firstElementChild
    was.current = newest
    if (came < 1 || !cell || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    row.current!.animate([{ transform: `translateX(${-Math.min(came, SHOWN) * cell.getBoundingClientRect().width}px)` }, { transform: "none" }], { duration: 700, easing: "cubic-bezier(.16,1,.3,1)" })
  }, [newest])
  const next = useTold((at) => (still ? "Stopped" : at - (now.blocks.at(-1)?.ts ?? at) > 90_000 ? "No new block" : "Next block"))
  useEffect(() => { const t = setTimeout(() => setLate(true), 10_000); return () => clearTimeout(t) }, [])
  const along = (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, all = [...e.currentTarget.querySelectorAll("a")]
    if (by) { e.preventDefault(); all[all.indexOf(document.activeElement as HTMLAnchorElement) + by]?.focus() }
  }
  return (
    <section className="tp" aria-label="The newest blocks" style={{ "--pace": `${Math.round(paceOf(blocks))}ms` } as CSSProperties}>
      {blocks.length ? <>
        <p className="tp-next" data-still={next !== "Next block" || undefined}>{next}{next !== "No new block" && <i key={newest} aria-hidden />}</p>
        <div className="tp-run" {...stand} onKeyDown={along}>
          <ol ref={row}>{blocks.slice(-SHOWN).reverse().map((b, i) => <li key={b.block}><Block b={b} name={nameOf(makers, b.by)} first={!i} /></li>)}</ol>
        </div>
        <button type="button" className="tp-still" aria-pressed={still} aria-label="Stop the movement" data-tip={still ? "Let it move again" : "Stop the movement"} onClick={() => setStill(!still)}>{still ? <Play size={17} weight="fill" aria-hidden /> : <Pause size={17} weight="fill" aria-hidden />}</button>
      </> : <p className="tp-none">{late ? "New blocks cannot be shown just now." : <Skeleton w={180} h={18} />}</p>}
    </section>
  )
}

const Turning = ({ m, most, now }: { m: Maker; most: number; now: boolean }) => (
  <li data-now={now || undefined}><Link to={`/address/${m.id}`} data-tip={`${m.name ?? short(m.id)}\n${plural(m.made, "block")} made since this half day began`}><span><Pattern id={m.id} size={13} /><Name>{m.name ?? short(m.id)}</Name></span><b><Num>{n(m.made)}</Num></b><i aria-hidden style={{ scale: `${m.made / most} 1` }} /></Link></li>
)
/** Every validator by name, with the blocks it made since the half day began. The one that made the newest is lit, and goes out slowly. `since` is when the half day began. */
export function Makers({ since, span }: { since: number | null; span?: 7 | 8 }) {
  const { blocks, makers } = useRound(), last = blocks.at(-1), all = useMemo(() => [...makers.values()].sort((a, b) => (a.name ?? "~").localeCompare(b.name ?? "~")), [makers])
  const most = Math.max(1, ...all.map((m) => m.made)), sum = all.reduce((a, m) => a + m.made, 0)
  return (
    <Panel id="makers" title={<><Term word="validator">Validators</Term> take turns making the blocks</>} span={span}>
      {!last ? <Skeleton h={440} /> : <>
        <div className="lk-figures mk-top" data-small>
          <Figure name="Newest block by"><span className="mk-name" data-tip={nameOf(makers, last.by)}><Name>{nameOf(makers, last.by)}</Name></span></Figure>
          <Figure name="Blocks this half day"><Num>{n(sum)}</Num></Figure>
          {since !== null && <Figure name="Rewards are counted in"><Until ts={since + HALF_DAY} /></Figure>}
        </div>
        <ul className="mk">{all.map((m) => <Turning key={m.id} m={m} most={most} now={m.id === last.by} />)}</ul>
      </>}
    </Panel>
  )
}

/** Seconds from each block to the next, for the newest ones. When a validator misses its turn the next column is twice as high. `aim` is the pace the chain sets itself. */
export function Beats({ aim }: { aim: number }) {
  const [{ blocks, makers }, stand] = useHeld(), go = useNavigate(), all = blocks.slice(1).map((b, i) => ({ b, s: (b.ts - blocks[i]!.ts) / 1000 })), late = all.filter((x) => x.s >= aim * 1.5).length
  return (
    <Panel id="beats" title={!all.length ? "The newest blocks" : late ? `${late} of the last ${all.length} blocks came late` : `The last ${all.length} blocks all came on time`} about="When a validator misses its turn, the next block comes later." aside={<span className="text-[14px] text-soft">Seconds between blocks</span>}>
      {!all.length ? <Skeleton h={200} /> : <div {...stand}>
        <Columns label="Seconds from one block to the next" h={150} each="a block" series={[{ name: "Seconds" }]} link={(from) => go(`/chain?block=${all[from]!.b.block}#events`)}
          cols={all.map(({ b, s }) => ({ label: `Block ${n(b.block)}`, tick: b.block % 10 ? undefined : n(b.block), values: [s], more: [["Made by", nameOf(makers, b.by)], ["Transactions", n(b.transactions)]] as const }))} />
      </div>}
    </Panel>
  )
}
