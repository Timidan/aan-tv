import { Crumb, Shell, Title } from "@/Shell"
import { Variant } from "./motion/frame"

/* Three marks for AAN-TV, drawn on the brand's 24-unit grid: ink and bone, one vermilion element each. Development only. */

const V = "var(--aan-vermilion)"

/** The pair: sender, recipient, and the recorded message between them. */
function Pair({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <rect x="2" y="7" width="7" height="10" fill="currentColor" />
      <rect x="15" y="7" width="7" height="10" fill="currentColor" />
      <rect x="9" y="11.25" width="6" height="1.5" fill="currentColor" />
      <rect x="10.5" y="10" width="4" height="4" fill={V} />
    </svg>
  )
}
/** The ledger stroke: four counted, the fifth crossing them; counted, never rated. */
function Tally({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {[3, 7.5, 12, 16.5].map((x) => <rect key={x} x={x} y="3" width="2.5" height="18" fill="currentColor" />)}
      <path d="M1.5 19.5 L21 4.5" stroke={V} strokeWidth="2.5" strokeLinecap="square" />
    </svg>
  )
}
/** The reel with a gap: the record as a ring of ticks; the missing one is marked, not hidden. */
function Reel({ size }: { size: number }) {
  const ticks = Array.from({ length: 10 }, (_, k) => (k / 10) * 360)
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {ticks.map((deg, k) => k === 2
        ? <rect key={deg} x="10.75" y="1.5" width="2.5" height="4" fill={V} transform={`rotate(${deg} 12 12)`} />
        : <rect key={deg} x="10.75" y="1.5" width="2.5" height="5" fill="currentColor" transform={`rotate(${deg} 12 12)`} />)}
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  )
}

const MARKS = [
  ["A", "The pair", "Sender, recipient, one vermilion tick on the message between them: the smallest drawing of what every page shows.", Pair],
  ["B", "The ledger stroke", "Four strokes and the fifth across them in vermilion. Counted in public, one at a time; nothing rated.", Tally],
  ["C", "The reel with a gap", "The record as a ring of ticks. One is missing and marked: the quiet weeks and the gaps are published too.", Reel],
] as const

function Sheet({ Mark }: { Mark: (p: { size: number }) => React.ReactElement }) {
  const sizes = [16, 24, 32, 48, 96]
  const tile = (bg: string, fg: string, label: string) => (
    <div className="grid gap-4 rounded-sm p-5" style={{ background: bg, color: fg }}>
      <div className="font-mono text-[11px] opacity-60">{label}</div>
      <div className="flex flex-wrap items-end gap-6">{sizes.map((s) => <div key={s} className="grid justify-items-center gap-1"><Mark size={s} /><span className="font-mono text-[10px] opacity-60">{s}</span></div>)}</div>
      <div className="flex items-center gap-3"><Mark size={28} /><span className="font-display text-[34px] leading-none tracking-[0.01em]">AAN<span style={{ color: V }}>–</span>TV</span></div>
      <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-[6px]" style={{ background: fg, color: bg }}><Mark size={20} /></span><span className="font-mono text-[11px] opacity-60">favicon, avatar</span></div>
    </div>
  )
  return <div className="grid gap-3 py-5 md:grid-cols-2">{tile("#F2EFE8", "#0A0A0A", "bone")}{tile("#0A0A0A", "#F2EFE8", "ink")}</div>
}

export function LogoSamples() {
  return (
    <Shell>
      <Crumb items={[["AAN-TV", "/"], "Logo samples"]} />
      <Title sub="Three marks on the brand's 24-unit grid, each at 16 to 96 pixels, in the lockup, and as a favicon or avatar. Ink and bone, one vermilion element; no gradients, no outline version.">Logo samples</Title>
      {MARKS.map(([letter, name, idea, Mark]) => <Variant key={letter} letter={letter} name={name} idea={idea}><Sheet Mark={Mark} /></Variant>)}
    </Shell>
  )
}
