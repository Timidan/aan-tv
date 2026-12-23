import type { ReactNode } from "react"

/** A reading that was taken and found nothing: said in words on an empty place, never softened into "loading".
 *  `glyph` is kept for callers and no longer draws. */
export function QuietState({ children }: { children: ReactNode; glyph?: "tape" | "filament" | "rosette" }) {
  return <p className="lk-quiet">{children}</p>
}
