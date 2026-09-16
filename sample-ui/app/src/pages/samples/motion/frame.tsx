/* The frame every variant fills: five numbered blocks with the same titles, so A, B and C line up. */

export const BLOCKS = [
  ["Linked hover", "Hover a day on the activity chart; the same day lights on the heatmap and the calendar strip."],
  ["Row to dossier", "Open a program from its table row; the row becomes the dossier head."],
  ["Chips and sort", "Filter by registry label and change the order; rows move to their new places."],
  ["Show all", "Expand the sender list from twelve to all of them."],
  ["Marks ignite", "The generated marks resolve once, when they come into view."],
] as const

export function Block({ n, powered, children }: { n: 1 | 2 | 3 | 4 | 5; powered: string; children: React.ReactNode }) {
  const [title, brief] = BLOCKS[n - 1]
  return (
    <section aria-label={`${n}. ${title}`} className="grid gap-3 border-t border-border py-5 md:grid-cols-[220px_1fr]">
      <div>
        <div className="font-mono text-[12px] text-bone-3">{n}</div>
        <h3 className="text-[18px] leading-tight text-bone">{title}</h3>
        <p className="mt-1 text-[13px] leading-snug text-bone-2">{brief}</p>
        <p className="mt-2 font-mono text-[12px] leading-snug text-bone-3">{powered}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export function Variant({ letter, name, idea, children }: { letter: string; name: string; idea: string; children: React.ReactNode }) {
  return (
    <section aria-label={`Variant ${letter}: ${name}`} className="mt-12">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-3">
        <span className="inline-flex size-8 items-center justify-center bg-bone font-display text-[22px] leading-none text-background">{letter}</span>
        <span className="font-mono text-[13px] text-bone">{name}</span>
        <span className="text-[14px] text-bone-2">{idea}</span>
      </div>
      <div className="rounded-sm border border-dashed border-bone-3 px-4">{children}</div>
    </section>
  )
}

/** A quiet placeholder while a variant is being built. */
export function Pending({ n }: { n: 1 | 2 | 3 | 4 | 5 }) {
  return <Block n={n} powered="being built"><div className="h-16 rounded-sm bg-card" /></Block>
}
