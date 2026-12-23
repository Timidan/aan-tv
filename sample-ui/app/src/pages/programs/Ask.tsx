import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Link, useLocation } from "react-router"
import { Party, fmtBlock } from "@/components/between"
import { A, Button, Choice, Facts, Field as Well, Fold, None, Panel, Skeleton, Table, Unavailable } from "@/look"
import { n, plural, short } from "@/lib/data"
import { HEXKIT_NOTE, hexkit } from "@/lib/vara"
import { blank, pick, wrong } from "@/sails/form"
import type { Answer, Field, Hex, Method, Named, Plain, Tool, Value } from "@/sails/types"
import { Bytes } from "./shared"
import "./ask.css"

/** "GetBalance" and "get_balance" both read "Get balance". */
const spoken = (name: string) => { const s = name.replace(/_+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1) }
const exact = (m: Method) => `${m.service}.${m.name}`
const ID = /^0x[0-9a-f]{64}$/i
const badSender = (s: string) => (!s || ID.test(s) ? null : "Paste an address: 0x and 64 characters")
const badVara = (s: string) => (!s || /^\d+(\.\d{1,12})?$/.test(s) ? null : "Use an amount like 1.5, with at most 12 digits after the point")

/* the blanks */

const HINTS = { address: "0x and 64 characters, or one that starts with kG", program: "0x and 64 characters, or one that starts with kG", message: "0x and 64 characters", code: "0x and 64 characters", hash: "0x and 64 characters", bytes: "0x and pairs of 0 to 9 and a to f" }
const PAGING: Record<string, string> = { Offset: "How many to skip. 0 starts at the first.", Limit: "How many to show, for example 20." }
type BlankProps = { label: string; tip?: string; field: Field; value: Value; show: boolean; onChange: (v: Value) => void }
const Group = ({ label, tip, children }: { label: string; tip?: string; children: ReactNode }) => <fieldset className="ak-set"><legend data-tip={tip}>{label}</legend>{children}</fieldset>

/** One thing to fill in, with what is wrong with it beside it once the reader has pressed. */
function Blank({ label, tip, field: f, value: v, show, onChange }: BlankProps) {
  const id = useId(), bad = show ? wrong(f, v) : null
  if (f.kind === "flag") return <Group label={label} tip={tip}><Choice label={label} value={v ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(x) => onChange(x === "yes")} /></Group>
  if (f.kind === "maybe") return <Group label={label} tip={tip}>
    <Choice label={label} value={v === null ? "no" : "yes"} options={[["no", "Leave empty"], ["yes", "Fill in"]]} onChange={(x) => { if ((v === null) === (x === "yes")) onChange(x === "yes" ? blank(f.of) : null) }} />
    {v !== null && <div className="ak-in"><Blank label="Value" field={f.of} value={v} show={show} onChange={onChange} /></div>}
  </Group>
  if (f.kind === "group" && !f.fields.length) return null
  if (f.kind === "group") return <Group label={label} tip={tip}><div className="ak-in"><Blanks fields={f.fields} values={v as Value[]} show={show} onChange={onChange} /></div></Group>
  if (f.kind === "choice") {
    const { pick: now, values } = v as { pick: string; values: Value[] }, fields = f.options.find((o) => o.name === now)?.fields ?? []
    return <div className="ak-set">
      <label className="lk-field"><span data-tip={tip}>{label}</span><select className="lk-well" value={now} aria-invalid={(bad && !fields.length) || undefined} aria-describedby={bad && !fields.length ? id : undefined} onChange={(e) => onChange(pick(f, e.target.value))}>
        {f.options.map((o) => <option key={o.name} value={o.name}>{spoken(o.name)}</option>)}</select>{bad && !fields.length && <small id={id} role="alert">{bad}</small>}</label>
      {fields.length > 0 && <div className="ak-in"><Blanks fields={fields} values={values} show={show} onChange={(x) => onChange({ pick: now, values: x })} /></div>}
    </div>
  }
  if (f.kind === "list") return <List label={label} tip={tip} field={f} value={v as Value[]} show={show} onChange={onChange} />
  const hint = f.kind === "hex" ? f.what === "bytes" && f.bytes ? `0x and ${n(f.bytes * 2)} characters` : f.what === "hash" && f.bytes ? `0x and ${f.bytes * 2} characters` : HINTS[f.what] : f.kind === "number" ? PAGING[label] : f.kind === "json" ? `Written as JSON: ${f.type}` : undefined
  return <Well label={label} data-tip={tip} hint={hint} error={bad ?? undefined} multiline={f.kind === "json"} rows={f.kind === "json" ? 4 : undefined} value={v as string} inputMode={f.kind === "number" && !f.signed ? "numeric" : undefined} spellCheck={f.kind === "text"} autoComplete="off" autoCapitalize={f.kind === "text" ? undefined : "off"} onChange={(e) => onChange(e.target.value)} />
}
/** The parts of a tuple have no name, or only their number. */
const named = (x: Named) => !/^\d*$/.test(x.name)
const Blanks = ({ fields, values, show, onChange }: { fields: Named[]; values: Value[]; show: boolean; onChange: (v: Value[]) => void }) => <>{fields.map((x, i) => <Blank key={x.name || i} label={named(x) ? spoken(x.name) : fields.length > 1 ? `Value ${i + 1}` : "Value"} tip={named(x) && spoken(x.name) !== x.name ? x.name : undefined} field={x.field} value={values[i]} show={show} onChange={(v) => onChange(values.map((old, k) => (k === i ? v : old)))} />)}</>

function List({ label, tip, field: f, value, show, onChange }: Omit<BlankProps, "field" | "value"> & { field: Extract<Field, { kind: "list" }>; value: Value[] }) {
  // each line keeps its own key, so that removing one leaves the words and the focus in the others
  const next = useRef(value.length), [keys, setKeys] = useState(() => value.map((_, i) => i)), box = useRef<HTMLDivElement>(null), one = label.toLowerCase()
  const bad = show && value.every((v) => !wrong(f.of, v)) ? wrong(f, value) : null
  const add = () => { setKeys([...keys, next.current++]); onChange([...value, blank(f.of)]); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(".ak-in > .ak-one:last-child :is(input, select, textarea, button)")?.focus()) }
  const drop = (i: number) => { setKeys(keys.filter((_, k) => k !== i)); onChange(value.filter((_, k) => k !== i)); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[data-add]")?.focus()) }
  return <Group label={label} tip={tip}><div ref={box} className="grid justify-items-start gap-3">
    {value.length > 0 && <div className="ak-in w-full">{value.map((v, i) => <div key={keys[i]} className="ak-one"><Blank label={`Entry ${i + 1}`} field={f.of} value={v} show={show} onChange={(x) => onChange(value.map((old, k) => (k === i ? x : old)))} />
      {f.length === null && <Button size="small" aria-label={`Remove entry ${i + 1} from ${one}`} onClick={() => drop(i)}>Remove</Button>}</div>)}</div>}
    {f.length === null && <Button size="small" data-add aria-label={`Add to ${one}`} onClick={add}>Add one</Button>}
    {bad && <small className="ak-bad" role="alert" tabIndex={-1}>{bad}</small>}
  </div></Group>
}

/* the answer */

const nested = (v: Plain): v is Plain[] | { [k: string]: Plain } => typeof v === "object" && v !== null
/** A value in a line. A large number comes as a bigint: grouped, never rounded. */
function Small({ v, name = "" }: { v: Plain; name?: string }): ReactNode {
  if (v === null) return <None />
  if (typeof v === "boolean") return v ? "Yes" : "No"
  if (typeof v === "number") return Number.isInteger(v) ? n(v) : String(v)
  if (typeof v === "bigint") return v.toLocaleString("en-GB")
  if (Array.isArray(v)) return v.length ? v.length === 1 ? "1 entry" : `${n(v.length)} entries` : <None />
  if (typeof v === "object") return plural(Object.keys(v).length, "value")
  // 32 bytes can also be a message or a hash, which has no page as an address
  if (ID.test(v)) return /hash|code|message|msg|root|salt/i.test(name) ? <span data-tip={v}>{short(v)}</span> : <Link className="lk-link" to={`/address/${v.toLowerCase()}`}><Party id={v.toLowerCase() as Hex} /></Link>
  if (/^0x[0-9a-f]{65,}$/i.test(v)) return <span data-tip={`${n((v.length - 2) / 2)} bytes`}>{short(v)}</span>
  return v === "" ? <span className="text-soft">Empty text</span> : v
}
const ORDER = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"]
function Shown({ v, label, top }: { v: Plain; label: string; top?: boolean }): ReactNode {
  if (Array.isArray(v)) {
    if (!v.length) return <p className="lk-quiet">An empty list.</p>
    const rows = v.map((x, i) => ({ x, i })), pairs = v.every((x) => Array.isArray(x) && x.length <= 6 && x.length === (v[0] as Plain[]).length), records = !pairs && v.every((x) => nested(x) && !Array.isArray(x))
    const heads = pairs ? ORDER.slice(0, (v[0] as Plain[]).length) : records ? [...new Set(v.flatMap((x) => Object.keys(x as object)))] : [], wide = heads.length > 6
    const cell = (x: Plain, k: string): Plain => (pairs ? (x as Plain[])[ORDER.indexOf(k)] : (x as { [k: string]: Plain })[k]) ?? null
    const cols = heads.length ? heads.slice(0, 6).map((k) => ({ wide: true, head: records ? spoken(k) : k, tip: records && spoken(k) !== k ? k : undefined, cell: ({ x }: { x: Plain }) => <Small v={cell(x, k)} name={k} /> })) : [{ head: "Value", cell: ({ x }: { x: Plain }) => <Small v={x} name={label} /> }]
    if (!heads.length && !top && v.length <= 10 && !v.some(nested)) return <ul className="grid gap-1">{v.map((x, i) => <li key={i}><Small v={x} name={label} /></li>)}</ul>
    // a row unfolds to what it could not show itself
    const rest = (x: Plain): Plain => (records && !wide ? Object.fromEntries(Object.entries(x as object).filter(([, y]) => nested(y))) : x)
    const deep = wide || v.some((x) => (heads.length ? heads.some((k) => nested(cell(x, k))) : nested(x)))
    return <Table label={label} rows={rows} rowKey={(r) => String(r.i)} top={10} cols={cols} open={deep ? ({ x }) => <Shown v={rest(x)} label={`${label}, details`} /> : undefined} />
  }
  if (nested(v)) return <Facts rows={Object.entries(v).map(([k, x]) => [spoken(k), nested(x) && (!Array.isArray(x) || x.length) ? <Shown v={x} label={spoken(k)} /> : <Small v={x} name={k} />])} />
  if (!top) return <Small v={v} name={label} />
  if (typeof v === "number" || typeof v === "bigint") return <div><p className="ak-big">{label}: <Small v={v} /></p><p className="lk-note">The program gives no unit.</p></div>
  return <p className={typeof v === "string" && v.length > 40 && !ID.test(v) ? "ak-text" : "ak-big"}>{v === null ? "Nothing" : <Small v={v} name={label} />}</p>
}

/** The tool gives every failure as a sentence. Only some of them are the program's own no. */
const AWAY = /^The public Vara node/, OWN = /^The (program (answered with|could not|stopped)|sender)/
const verdict = (why: string, order: boolean) => (!OWN.test(why) ? "No answer" : order ? "It would fail" : "The program said no")
function Said({ a, m, nobody }: { a: Answer; m: Method; /** no sender was filled in */ nobody: boolean }) {
  const order = m.kind === "order"
  return <>
    {a.ok ? <>{order && <p>It would work{a.value === null ? ", and gives nothing back." : ". This is what it would give back."}</p>}{!(order && a.value === null) && <Shown v={a.value} label={spoken(m.name)} top />}</>
      : <div><p className="ak-bad">{verdict(a.why, order)}</p><p className="ak-text">{a.why}</p>{order && nobody && OWN.test(a.why) && <p>Tried as nobody in particular. Fill in a sender to try it as that account.</p>}</div>}
    {a.block !== null && <p className="lk-note">Read at <A to={`/chain?block=${a.block}`}>block {fmtBlock(a.block)}</A>.</p>}
    {a.asked && <Fold summary="The exact bytes"><div className="grid gap-4"><Bytes hex={a.asked} size={(a.asked.length - 2) / 2} what="Asked" />{a.ok && <Bytes hex={a.answered} size={(a.answered.length - 2) / 2} what="Answered" />}</div></Fold>}
  </>
}

/* the panel */

type Got = { at: "idle" } | { at: "asking"; old: Answer | null } | { at: "said"; answer: Answer } | { at: "away"; why: string }

/** What a program can be asked, asked here. Questions are free; an order is only tried on a public node, never sent. */
export function Ask({ id, code }: { id: string; code: string }) {
  const [on, setOn] = useState(false), key = useRef<HTMLButtonElement>(null), was = useRef(false), { hash, key: visit } = useLocation(), [seen, setSeen] = useState("")
  // the link under the page's title promises the tool, so it opens it, each time it is followed
  if (hash === "#ask" && seen !== visit) { setSeen(visit); setOn(true) }
  useEffect(() => { if (was.current && !on) key.current?.focus(); was.current = on }, [on])
  return <Panel id="ask" title="Ask this program" aside={on && <Button size="small" onClick={() => setOn(false)}>Close</Button>}>
    {on ? <Open id={id} code={code} /> : <div className="grid justify-items-start gap-3"><p>Free, and no wallet needed. Nothing you do here is sent.</p><button ref={key} type="button" className="lk-key" onClick={() => setOn(true)}>See what you can ask</button></div>}
  </Panel>
}

function Open({ id, code }: { id: string; code: string }) {
  const [tool, setTool] = useState<Tool | null>(null), [error, setError] = useState<string | null>(null), [again, setAgain] = useState(0), box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [again])
  useEffect(() => {
    let gone = false, mine: Tool | null = null
    import("@/sails/open").catch(() => { throw new Error("The server did not send the tool.") }).then((x) => x.open(id as Hex, code as Hex)).then((t) => { if (gone) t.close(); else { mine = t; setTool(t) } }, (e: Error) => { if (!gone) setError(e.message) })
    return () => { gone = true; mine?.close() }
  }, [id, code, again])
  return <div ref={box} className="ak" data-two={!!tool?.methods.length || undefined} tabIndex={-1} role="group" aria-label="Ask this program">
    {error ? <CouldNotOpen why={error} onAgain={() => { setError(null); setAgain(again + 1) }} />
      : !tool ? <div role="status" className="grid gap-4 content-start"><span className="sr-only">Reading what it can be asked</span><Skeleton w="min(100%, 16em)" h={28} /><Skeleton h={40} /><Skeleton h={40} /><Skeleton h={40} /></div>
      : tool.methods.length ? <Desk tool={tool} id={id} /> : <p className="lk-quiet">Its interface names nothing it can be asked.</p>}
  </div>
}

/** The why goes in as an element: a plain sentence about the server would bring a second "Try again", which reads the page's figures. */
const CouldNotOpen = ({ why, onAgain }: { why: string; onAgain: () => void }) => <div role="alert" className="grid content-start justify-items-start gap-3"><Unavailable what="What this program can be asked could not be read." why={<>{why}</>} />{/^The server/.test(why) && <Button onClick={onAgain}>Try again</Button>}</div>

/** The first sentence of what the program says of a method. */
const gist = (m: Method) => m.about?.replace(/`/g, "").split(/(?<=\.)\s/)[0]
const UNSENT = "Nothing is sent. You only see what would happen."
function Desk({ tool, id }: { tool: Tool; id: string }) {
  const questions = tool.methods.filter((m) => m.kind === "question"), orders = tool.methods.filter((m) => m.kind === "order"), many = new Set(tool.methods.map((m) => m.service)).size > 1
  const [picked, setPicked] = useState((questions[0] ?? orders[0]).key), m = tool.methods.find((x) => x.key === picked)!, set = useId(), asks = m.kind === "question", shown = asks ? questions : orders
  // a program of several services names each one once, above its own methods
  const parts = (list: Method[]) => [...new Set(list.map((x) => x.service))].map((service) => [service, list.filter((x) => x.service === service)] as const)
  const choices = (what: string, list: Method[]) => parts(list).map(([service, own]) => <optgroup key={service} label={many ? `${what}: ${spoken(service).toLowerCase()}` : what}>{own.map((x) => <option key={x.key} value={x.key}>{spoken(x.name)}</option>)}</optgroup>)
  return <>
    {/* a phone has no room for the list beside its form, so it gets its own way of choosing */}
    <label className="lk-field ak-pick"><span>What to ask</span><select className="lk-well" value={picked} onChange={(e) => setPicked(e.target.value)}>{choices("Questions", questions)}{choices("Try an order", orders)}</select>{m.kind === "order" && <small>{UNSENT}</small>}</label>
    <div className="ak-side">
      {questions.length > 0 && orders.length > 0 ? <Choice label="What to do" value={m.kind} options={[["question", "Questions"], ["order", "Try an order"]]} onChange={(k) => setPicked((k === "question" ? questions : orders)[0].key)} /> : <h3>{asks ? "Questions" : "Try an order"}</h3>}
      {!asks && <p>{UNSENT}</p>}
      <div key={m.kind} className="ak-list" role="radiogroup" aria-label={asks ? "Questions" : "Orders"}>{parts(shown).map(([service, own]) => <div key={service}>{many && <h4>{spoken(service)} {asks ? "questions" : "orders"}</h4>}
        {own.map((x) => <label key={x.key} data-tip={exact(x)}><input type="radio" className="sr-only" name={set} checked={x.key === picked} onChange={() => setPicked(x.key)} /><b>{spoken(x.name)}</b>{x.about && <small>{gist(x)}</small>}</label>)}</div>)}</div>
    </div>
    <One key={m.key} tool={tool} m={m} id={id} />
  </>
}

function One({ tool, m, id }: { tool: Tool; m: Method; id: string }) {
  const [values, setValues] = useState(() => m.args.map((a) => blank(a.field))), [from, setFrom] = useState(""), [vara, setVara] = useState(""), [show, setShow] = useState(false), [got, setGot] = useState<Got>({ at: "idle" })
  const form = useRef<HTMLFormElement>(null), run = useRef<AbortController | null>(null), order = m.kind === "order", asking = got.at === "asking"
  useEffect(() => () => run.current?.abort(), [])
  // an answer belongs to what was asked, so it goes when a blank changes
  const change = <T,>(set: (x: T) => void) => (x: T) => { run.current?.abort(); set(x); setGot({ at: "idle" }) }
  const badFrom = badSender(from), badAmount = badVara(vara)
  const go = async () => {
    if (asking) return
    if (m.args.some((a, i) => wrong(a.field, values[i])) || badFrom || badAmount) {
      setShow(true)
      requestAnimationFrame(() => { form.current?.querySelector<HTMLElement>('[aria-invalid="true"], .ak-bad')?.focus() })
      return
    }
    const mine = new AbortController(); run.current = mine
    setGot({ at: "asking", old: got.at === "said" ? got.answer : null })
    try {
      const answer = await tool.run(m.key, values, { signal: mine.signal, ...(from ? { from: from as Hex } : {}), ...(vara ? { vara } : {}) })
      if (!mine.signal.aborted) setGot(!answer.ok && AWAY.test(answer.why) ? { at: "away", why: answer.why } : { at: "said", answer })
    } catch { if (!mine.signal.aborted) setGot({ at: "away", why: "The public Vara node could not be reached." }) }
  }
  const answer = got.at === "said" ? got.answer : got.at === "asking" ? got.old : null
  return <form ref={form} className="ak-form" noValidate onSubmit={(e) => { e.preventDefault(); void go() }}>
    <header><h3 data-tip={exact(m)}>{spoken(m.name)}</h3>{m.about && <p>{m.about.replace(/`/g, "")}</p>}</header>
    <Blanks fields={m.args} values={values} show={show} onChange={change(setValues)} />
    {order && <><Well label="VARA sent with it" hint="Empty means none." error={show && badAmount ? badAmount : undefined} inputMode="decimal" autoComplete="off" value={vara} onChange={(e) => change(setVara)(e.target.value.trim())} /><Well label="Sender" hint="An address, 0x and 64 characters. Empty means nobody in particular." error={show && badFrom ? badFrom : undefined} value={from} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={(e) => change(setFrom)(e.target.value.trim())} /></>}
    <div className="ak-go"><Button type="submit" kind="lead" aria-disabled={asking}>{asking ? order ? "Trying" : "Asking" : order ? "Try it" : "Ask"}</Button>{order && <A to={hexkit.program(id)} data-tip={HEXKIT_NOTE}>Send it for real with HexKit</A>}</div>
    <p className="sr-only" role="status">{got.at === "asking" ? "Asking the program" : got.at === "said" ? spokenAnswer(got.answer, order) : ""}</p>
    {got.at === "away" ? <div className="ak-said" role="alert"><Unavailable what="No answer yet" why={got.why.replace(/ (Check your connection and try|Try) again\.$/, "")} /><div><Button onClick={() => void go()}>Try again</Button></div></div>
      : answer ? <div className="ak-said" data-old={asking || undefined}><Said a={answer} m={m} nobody={!from} /></div>
      : asking && <div className="ak-said" aria-hidden><Skeleton w="min(100%, 12em)" h={38} /><Skeleton w="min(100%, 16em)" h={20} /></div>}
  </form>
}
const spokenAnswer = (a: Answer, order: boolean) => !a.ok ? `${verdict(a.why, order)}. ${a.why}` : order ? "It would work." : nested(a.value) ? "The program answered." : `The program answered: ${a.value === null ? "nothing" : a.value === true ? "yes" : a.value === false ? "no" : a.value}`
