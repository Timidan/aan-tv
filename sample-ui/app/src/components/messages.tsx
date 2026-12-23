import { useState, type ReactNode } from "react"
import { Ago } from "@/components/live"
import { Link } from "react-router"
import { CaretRight } from "@phosphor-icons/react"
import { Party, nameOf, shapeOf, useNamesRead } from "@/components/between"
import { Word } from "@/look"
import { n, plural } from "@/lib/data"
import type { Activity, Hex, LiveMessage, Outcome } from "@/lib/live"
import { deed } from "@/pages/programs/sentence"

/** What came of a message, for people. The message's own page tells "answered" from "ran and sent no reply". */
export const RESULT: Record<Outcome, string> = { answered: "Done", done: "Done", failed: "Failed", not_run: "Did not run", waiting: "Not finished", queued: "In the queue", sent: "Sent" }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), FOLD = 3

/** A message and the messages in the list that it caused. */
interface Group { m: LiveMessage; kids: LiveMessage[] }
const alike = (a: LiveMessage, b: LiveMessage) => a.from === b.from && a.to === b.to && a.method === b.method && a.entry === b.entry && a.outcome === b.outcome
const same = (a: Group, b: Group) => alike(a.m, b.m) && a.kids.length === b.kids.length && a.kids.every((k, i) => alike(k, b.kids[i]))
const isMessage = (x: LiveMessage | Activity): x is LiveMessage => "outcome" in x

/** One caused by another in the list goes under its cause, and three alike in a row are one counted row. A failed one always keeps its own. */
function gather(items: readonly (LiveMessage | Activity)[]): (Group[] | Activity)[] {
  const byId = new Map(items.filter(isMessage).map((m) => [m.id, { m, kids: [] } as Group]))
  const list = items.flatMap((x): (Group | Activity)[] => {
    if (!isMessage(x)) return [x]
    let cause = x
    while (cause.parent && byId.has(cause.parent)) cause = byId.get(cause.parent)!.m
    if (cause === x || shapeOf(x.outcome) === "failed") return [byId.get(x.id)!]
    byId.get(cause.id)!.kids.push(x)
    return []
  })
  const out: (Group[] | Activity)[] = []
  for (let i = 0, j = 1; i < list.length; i = j, j = i + 1) {
    const first = list[i]
    if (!("m" in first)) { out.push(first); continue }
    if (shapeOf(first.m.outcome) !== "failed") while (j < list.length && "m" in list[j] && same(first, list[j] as Group)) j++
    const run = list.slice(i, j) as Group[]
    if (run.length < FOLD) out.push(...run.map((g) => [g])); else out.push(run)
  }
  return out
}

const Who = ({ id, program }: { id: Hex; program: boolean }) => <Link to={`/${program ? "programs" : "address"}/${id}`} className="font-normal!"><Party id={id} asProgram={program} /></Link>

/** Messages, and anything else that happened, as rows in the order given: who, what they did, with which program, what came of it and when.
 *  The page of one address passes it as `me`, and the column that would only repeat it goes. `more` says that older ones are not in the list. */
export function Messages({ items, me, more = false, label = "Messages" }: { items: readonly (LiveMessage | Activity)[]; me?: Hex; more?: boolean; label?: string }) {
  useNamesRead()
  // a row is open while any of its messages is in here, so it stays open when newer or older ones join it
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const rows = gather(items), messages = items.filter(isMessage), from = !me || messages.some((m) => m.from !== me), any = messages.length > 0, to = any && (!me || messages.some((m) => m.to !== me && m.entry !== "event"))
  const line = (m: LiveMessage, key: string, extra?: ReactNode, turn?: () => void) => {
    const event = m.entry === "event", sent = m.entry === "sent", shape = shapeOf(m.outcome), name = nameOf(m.to, true).name
    return <tr key={key} data-under={key[0] === "u" || undefined} data-more={!!turn || undefined} onClick={turn && ((e) => { if (!(e.target as Element).closest("a, button, [popover]")) turn() })}>
      {from && <td className="ms-who"><Who id={m.from} program={sent || event} /></td>}
      <td className="ms-what"><span className="flex flex-wrap items-baseline gap-x-3"><Link to={`/message/${m.id}`}>{cap(deed(m, name))}</Link>{extra}</span>{m.reason ? <small>{m.reason}</small> : null}</td>
      {to && <td className="ms-to">{!event && <Who id={m.to} program={!sent} />}</td>}
      <td className="ms-end">{!event && (shape === "ran" ? RESULT[m.outcome] : <Word tone={shape === "failed" ? "failed" : undefined}>{RESULT[m.outcome]}</Word>)}</td>
      <td className="ms-when" data-num><Ago ts={m.ts} /></td>
    </tr>
  }
  return (
    <div className="lk-scroll"><table className="lk-table lk-messages" data-keep aria-label={label}>
      <thead><tr>{from && <th scope="col">Who</th>}<th scope="col">{any ? "What they did" : "What happened"}</th>{to && <th scope="col">To</th>}{any && <th scope="col">Result</th>}<th scope="col" data-num>When</th></tr></thead>
      <tbody>{rows.flatMap((row, i) => {
        if (!Array.isArray(row)) return [<tr key={`a${row.rev}`}>
          {from && <td className="ms-who">{row.who && <Who id={row.who} program={nameOf(row.who).kind === "application"} />}</td>}
          <td className="ms-what">{row.href ? <Link to={row.href}>{row.title}</Link> : <b>{row.title}</b>}</td>
          {to && <td className="ms-to" />}{any && <td className="ms-end" />}<td className="ms-when" data-num><Ago ts={row.ts} /></td>
        </tr>]
        const { m, kids } = row[0], many = row.length, all = row.flatMap((g) => [g.m, ...g.kids]), isOpen = row.some((g) => open.has(g.m.id))
        const toggle = () => setOpen((was) => { const next = new Set(was); if (isOpen) for (const g of row) next.delete(g.m.id); else next.add(m.id); return next })
        const said = [many > 1 && `${more && i === rows.length - 1 ? "at least " : ""}${n(many)} times`, kids.length > 0 && `${many > 1 ? "each " : ""}${kids.every((k) => k.entry === "sent") ? "sent" : "caused"} ${plural(kids.length, "message")}`].filter(Boolean).join(", ")
        return [line(m, m.id, said && <button type="button" className="ms-more" aria-expanded={isOpen} onClick={toggle}><CaretRight size={12} weight="bold" aria-hidden />{said}</button>, said ? toggle : undefined), ...(isOpen ? all.slice(1).map((x) => line(x, `u${x.id}`)) : [])]
      })}</tbody>
    </table></div>
  )
}
