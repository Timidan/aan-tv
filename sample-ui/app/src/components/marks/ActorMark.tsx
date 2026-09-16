import { D, handleOf, kindOf } from "@/lib/data"
import { GlyphMark } from "./GlyphMark"

/** The generated mark for any id, with its handle and kind from the shared resolvers. Five ids are both a participant
 *  and a program: the participant wins unless `asProgram` (program rows, recipients), and the handle follows the kind. */
export function ActorMark({ id, size = 20, decorative = true, asProgram = false }: { id: string; size?: number; decorative?: boolean; asProgram?: boolean }) {
  const kind = kindOf(id, asProgram)
  return <GlyphMark id={id} handle={kind === "participant" ? D.participants[id].handle : handleOf(id)} kind={kind} size={size} decorative={decorative} />
}
