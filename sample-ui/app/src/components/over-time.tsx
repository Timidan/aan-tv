import { Columns, type Column } from "@/look"
import { fmtDay, n } from "@/lib/data"
import type { Deeds } from "@/lib/live"

const HOUR = 3_600_000, UPKEEP = "ethereum_blocks"
const say = (ts: number, o: Intl.DateTimeFormatOptions) => new Date(ts).toLocaleDateString("en-GB", { timeZone: "UTC", ...o }), clock = (ts: number) => new Date(ts).toISOString().slice(11, 16)
const EVERY: Record<number, string> = { 1: "Messages per hour", 6: "Messages every six hours", 24: "Messages per day" }
/** What one column of the chart holds, as a panel's name. Pass the days asked for while nothing is read yet. */
export const everyName = (d: Deeds | null, days = 30) => EVERY[d ? d.bin_ms / HOUR : days <= 2 ? 1 : days <= 10 ? 6 : 24]
/** One part of the time in words: "Tuesday 9 December", or "9 December, 12:00 to 18:00". */
export const binName = (d: Deeds, ts: number) => (d.bin_ms === 24 * HOUR ? say(ts, { weekday: "long", day: "numeric", month: "long" }) : `${say(ts, { day: "numeric", month: "long" })}, ${clock(ts)} to ${clock(ts + d.bin_ms)}`)

/** Messages over time by the clock. `upkeep` sets the copying of Ethereum's blocks apart; otherwise the failed ones stand on top in red.
 *  With `onPick` a press on a column, or a drag over some, hands over the blocks their messages lie in. */
export function OverTime({ read: d, upkeep, h = 250, onPick }: { read: Deeds; upkeep?: boolean; h?: number; onPick?: (from: number, to: number) => void }) {
  const cols = d.bins.map((b): Column => {
    const up = b.by[UPKEEP] ?? 0, from = Math.max(b.ts, d.from_ts), open = b.ts + d.bin_ms > d.to_ts + 60_000 // the last block of a finished hour stands a few seconds before its end
    return {
      label: binName(d, b.ts), ends: d.bin_ms === 24 * HOUR ? undefined : [`${say(b.ts, { day: "numeric", month: "long" })}, ${clock(b.ts)}`, `${say(b.ts + d.bin_ms, { day: "numeric", month: "long" })}, ${clock(b.ts + d.bin_ms)}`], tick: d.bin_ms === HOUR ? clock(b.ts) : new Date(b.ts).getUTCHours() === 0 ? fmtDay(b.ts) : undefined,
      values: b.count === null ? null : upkeep ? [b.count - up, up] : [b.count - b.failed, b.failed], partial: open ? "so far" : from > b.ts ? `from ${clock(from)}` : undefined, more: upkeep ? [["Failed", n(b.failed)]] : undefined,
    }
  })
  return <Columns label="Messages over time" h={h} cols={cols} link={onPick && ((a, b) => { const at = d.bins.slice(a, b + 1).flatMap((x) => (x.blocks ? [x.blocks] : [])); if (at.length) onPick(at[0][0], at.at(-1)![1]) })}
    series={upkeep ? [{ name: "People and apps" }, { name: "Copying Ethereum’s blocks", color: "var(--pale)" }] : [{ name: "Went through" }, { name: "Failed", color: "var(--critical)" }]} />
}
