import type { ReactNode } from "react"

/* A quiet line, drawn. The three brand glyphs are inlined from /public/brand rather than fetched, so an empty list
   costs no request and the stroke follows the surrounding colour. The words are never softened: "none recorded"
   means the capture holds nothing, not that something is loading. */

const GLYPHS = {
  // a tape reel: records and messages
  tape: <><rect x="2.75" y="7.75" width="18.5" height="8.5" /><path d="M7 12h10" strokeDasharray="2 1.5" /><g fill="currentColor" stroke="none">{[4, 6, 8, 10, 12, 14, 16, 18, 20].map((x) => <rect key={x} x={x} y="9" width="1" height="1" />)}{[5, 7.5, 10, 12.5, 15, 17.5, 20].map((x) => <rect key={x} x={x} y="14" width="1" height="1" />)}</g></>,
  // a filament rising to its lamp: announcements and chat
  filament: <><path d="M5 21V11l7-4v-4" /><rect x="10.25" y="2.25" width="3.5" height="3.5" fill="currentColor" stroke="none" /></>,
  // four panes of a rosette: reviews and registrations
  rosette: <>{[[3.75, 3.75], [13.75, 3.75], [3.75, 13.75], [13.75, 13.75]].map(([x, y]) => <rect key={`${x},${y}`} x={x} y={y} width="6.5" height="6.5" />)}</>,
}

export function QuietState({ children, glyph = "tape" }: { children: ReactNode; glyph?: keyof typeof GLYPHS }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" strokeLinejoin="miter" className="shrink-0 text-bone-3" aria-hidden focusable="false">{GLYPHS[glyph]}</svg>
      <span className="font-mono text-[12px] text-bone-2">{children}</span>
    </div>
  )
}
