import { short } from "@/lib/data"
import type { Hex } from "@/lib/live"
import { Pattern } from "@/components/Pattern"
import { useNames, useShared } from "./names"

/** An address by its name. Two parties on the page with one name show their short ids as well. */
export function Party({ id, asProgram = false }: { id: Hex; asProgram?: boolean }) {
  const { name, named } = useNames(id, asProgram), shared = useShared(id, name, named)
  return <span data-tip={named ? undefined : id} className={named ? "[overflow-wrap:break-word]" : "whitespace-nowrap"}>{!named && <><Pattern id={id} /> </>}{name}{shared && <>{" "}<small data-tip={id} className="ml-1 whitespace-nowrap text-[14px] font-normal text-soft">{short(id)}</small></>}</span>
}
