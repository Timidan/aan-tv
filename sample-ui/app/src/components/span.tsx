import { useSearchParams } from "react-router"
import { Choice } from "@/look"

const SPANS = [["1", "Day"], ["7", "7 days"], ["30", "30 days"]] as const
export type Span = (typeof SPANS)[number][0]
export const LONG: Record<Span, string> = { 1: "day", 7: "7 days", 30: "30 days" }

/** How much time a page shows, kept in the address bar as `days`. A choice drops a single stretch (`from`, `to`) that was picked before. */
export function useSpan(start: Span = "30") {
  const [params, setParams] = useSearchParams(), asked = params.get("days") as Span
  const set = (v: Span) => setParams((q) => { q.set("days", v); q.delete("from"); q.delete("to"); return q }, { replace: true, preventScrollReset: true })
  return [asked in LONG ? asked : start, set] as const
}
export const SpanChoice = ({ value, onChange }: { value: Span; onChange: (v: Span) => void }) => <Choice<Span> label="How much time the page shows" value={value} onChange={onChange} options={SPANS} />
