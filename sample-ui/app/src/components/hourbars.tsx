import { plural } from "@/lib/data"

/* One UTC day's messages, hour by hour. Twenty-four numbers and their largest: a div each, no chart library.
   A recorded zero keeps a grid-grey hairline rather than nothing, so an empty hour is still an hour on the row;
   the hover target is the whole column, because a two-pixel bar is not something a pointer can find. */

const hh = (h: number) => String(h).padStart(2, "0")
const span = (h: number) => `${hh(h)}:00–${hh(h + 1)}:00`

export function HourBars({ hours, height = 40 }: { hours?: number[]; height?: number }) {
  // a summary read before the hours existed has none: draw nothing rather than throw
  if (!Array.isArray(hours) || hours.length !== 24) return null
  const max = Math.max(0, ...hours)
  const busiest = hours.indexOf(max)
  return (
    <div>
      <div role="img" className="flex items-end gap-px" style={{ height }}
        aria-label={max > 0 ? `Messages through the day, UTC. Busiest hour ${span(busiest)} with ${plural(max, "message")}.` : "Messages through the day, UTC. No messages."}>
        {hours.map((v, h) => (
          <div key={h} title={`${span(h)} · ${plural(v, "message")}`} className="flex h-full flex-1 items-end">
            <div className="w-full" style={{ height: v ? Math.max(2, Math.round((v / max) * height)) : 1, background: v ? "var(--series-1)" : "var(--grid)" }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex justify-between font-mono text-[10px] text-bone-3">{[0, 6, 12, 18, 24].map((t) => <span key={t}>{hh(t)}</span>)}</div>
    </div>
  )
}
