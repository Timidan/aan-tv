import { useId } from "react"
import type { ActorKind } from "@/lib/data"
import { bytes } from "./hash"

// Colours are theme tokens (index.css --mark-*): one neutral tile for every id, about 1.4:1 against the card so the
// cuts still read; a hue per id read as a category.
const INK = "var(--mark-ink)", RIM = "var(--mark-rim)", TILE = "var(--mark-tile)"
// hollow kinds sit on the page, not on a tile, so their rim and letter take the page ink (the same values in dark)
const INK_HOLLOW = "var(--mark-ink-hollow)", RIM_HOLLOW = "var(--mark-rim-hollow)"

/** What the mark stands for, in words: its accessible name when it is not decorative. */
export const KIND_WORD: Record<ActorKind, string> = { participant: "participant", application: "application", coordination: "coordination program", other: "unregistered address" }

// Six corner cuts on a 16-unit grid, drawn for the top-left corner and rotated to the others:
// square, chamfer 4, square bite 3, shallow bite 4x2, deep bite 2x4, two-step stair.
const CUTS = [[[0, 0]], [[0, 4], [4, 0]], [[0, 3], [3, 3], [3, 0]], [[0, 2], [4, 2], [4, 0]], [[0, 4], [2, 4], [2, 0]], [[0, 4], [2, 4], [2, 2], [4, 2], [4, 0]]]
// The notch sits clear of the cuts, 2 deep: left of centre, right of centre, or wide across the centre.
const NOTCHES = [[6, 2], [8, 2], [6, 4]]

/** Monogram tile. The handle's first character, in its registered case, in Geist Mono on a tile whose four corners
 *  and one edge notch come from the id bytes, so shared initials still draw different tiles. An unregistered address
 *  prints as 0x…, so it draws the first hex digit after the 0x. Kind is the frame, never the colour: participant
 *  solid, application solid with a rim, coordination hollow with a rim, other hollow with a dashed rim. */
export function GlyphMark({ id, handle, kind, size = 24, decorative = false }: { id: string; handle: string; kind: ActorKind; size?: number; decorative?: boolean }) {
  const clip = `gm${useId().replace(/[^\w-]/g, "")}`
  const b = bytes(id)
  const f = b.slice(0, 8).map((x, i) => x ^ b[i + 8] ^ b[i + 16] ^ b[i + 24]) // fold all 32 bytes, so zero-padded ids still vary
  const r = (v: number) => Math.round((v * size) / 16)
  const side = f[0] & 3, [ns, nw] = NOTCHES[(f[0] >> 2) % 3]
  // Walk clockwise; side k draws its starting corner, then the notch if it has it, rotated into place.
  const pts = [0, 1, 2, 3].flatMap((k) =>
    [...CUTS[f[4 + k] % 6], ...(k === side ? [[ns, 0], [ns, 2], [ns + nw, 2], [ns + nw, 0]] : [])]
      .map(([x, y]) => [[x, y], [16 - y, x], [16 - x, 16 - y], [y, 16 - x]][k]))
  const d = "M" + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join("L") + "Z"
  const solid = kind === "participant" || kind === "application", rim = kind !== "participant"
  // The rim is a double-width stroke clipped to the tile, so it lands inside the edge on whole pixels.
  const fs = Math.round(size * 0.625)
  const glyph = (/^0x/i.test(handle) ? handle.charAt(2) : handle.charAt(0)) || "?"
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": `${handle || id.slice(0, 10)}, ${KIND_WORD[kind]}` })}>
      {rim && <clipPath id={clip}><path d={d} /></clipPath>}
      {solid && <path d={d} style={{ fill: TILE }} />}
      {rim && <path d={d} fill="none" style={{ stroke: solid ? RIM : RIM_HOLLOW }} strokeWidth={2 * Math.max(1, Math.round(size / 24))} strokeDasharray={kind === "other" ? `${r(2)} ${r(2)}` : undefined} clipPath={`url(#${clip})`} />}
      <text x={size / 2} y={Math.round(size / 2 + 0.355 * fs)} textAnchor="middle" fontFamily='"Geist Mono", ui-monospace, monospace' fontWeight={500} fontSize={fs} style={{ fill: solid ? INK : INK_HOLLOW, userSelect: "none" }}>{glyph}</text>
    </svg>
  )
}
