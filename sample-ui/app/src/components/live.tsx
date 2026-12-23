import { Fragment, type CSSProperties, type ReactNode } from "react"
import { CaretDown, CaretUp } from "@phosphor-icons/react"
import { age } from "@/components/between/names"
import { amount, Vara } from "./vara"
import { about, momentTip, n, sumTip } from "@/lib/data"
import { useTold } from "@/lib/heart"

/** A figure whose digits roll to their new place. It is read, copied and found as plain text. */
export function Num({ children }: { children: string | number }) {
  return amount(children, digits)
}
function digits(children: string | number) {
  const s = String(children), words = s.split(" ")
  return <span className="nu"><span className="sr-only">{s}</span><span aria-hidden>{words.map((w, k) => <Fragment key={words.length - k}>{k > 0 && " "}{!/\d/.test(w) ? w
    : <span className="nu-w">{[...w].map((c, i) => <span key={w.length - i} className={/\d/.test(c) ? "nu-d" : undefined} style={{ "--d": c, "--i": w.length - 1 - i } as CSSProperties}>{c}</span>)}</span>}</Fragment>)}</span></span>
}

/** A rounded figure. Keep the raw balance for the slip whenever it is known. */
export function Sum({ value, unit = "VARA", decimals = 12, children }: { value: number | string | bigint; unit?: string; decimals?: number; children?: ReactNode }) {
  const shown = children ?? <Num>{about(typeof value === "number" ? value : Number(value) / 10 ** decimals)}</Num>
  return <span data-tip={sumTip(value, unit, decimals)}>{unit === "VARA" ? <Vara>{shown}</Vara> : shown}</span>
}

/** A day, block or relative time with the same moment behind it. */
export function Moment({ ts, children }: { ts: number | string; children: ReactNode }) {
  return <time dateTime={new Date(ts).toISOString()} data-tip={momentTip(ts)}>{children}</time>
}

/** How long ago something was, counted on while the page is open: "16 sec ago". */
export function Ago({ ts }: { ts: number }) {
  const s = useTold((now) => age(ts, now))
  return <Moment ts={ts}><Num>{s}</Num></Moment>
}

const two = (v: number) => String(v).padStart(2, "0")
/** What is left of a stretch of time, in days or, for the last two of them, down to the second. */
export function left(ts: number, now: number) {
  const s = Math.max(0, Math.round((ts - now) / 1000))
  return s >= 172_800 ? `${Math.round(s / 86_400)} days` : s >= 3600 ? `${Math.floor(s / 3600)} h ${two(Math.floor(s / 60) % 60)} min ${two(s % 60)} s` : `${Math.floor(s / 60)} min ${two(s % 60)} s`
}
/** More or less than before, in percent. `was` names the time before, `say` writes a value; the tooltip has both. */
export function Change({ from, to, was, say = (v) => n(v) }: { from: number; to: number; was: string; say?: (v: number) => string }) {
  if (!from) return null
  const p = (to / from - 1) * 100, size = Math.abs(p), Way = p < 0 ? CaretDown : CaretUp
  return <span className="by" tabIndex={0} data-tip={`${say(to)} now\n${say(from)} ${was}`}>{size < .05 ? "No change" : <><Way size={11} weight="fill" aria-hidden /><span className="sr-only">{p < 0 ? "Down" : "Up"} </span><Num>{`${size.toFixed(size < 10 ? 1 : 0)}%`}</Num></>}</span>
}
export function Until({ ts }: { ts: number }) {
  const s = useTold((now) => left(ts, now))
  return <Moment ts={ts}><Num>{s}</Num></Moment>
}
