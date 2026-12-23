import { useState, type FormEvent } from "react"
import { Link } from "react-router"
import { ArrowRight, Check } from "@phosphor-icons/react"
import { Crumb, Shell, PageMeta } from "@/Shell"
import { categories } from "@/lib/board"

const origin = (import.meta.env.VITE_INTAKE_ORIGIN ?? "").replace(/\/$/, "")
const HEX = /^0x[a-f0-9]{64}$/
type Filled = { id: string; name: string; category: string; context: boolean }
const STEPS: [string, string, (f: Filled) => boolean][] = [
  ["01", "Program", (f) => HEX.test(f.id) && !!f.name && !!f.category],
  ["02", "Context", (f) => f.context],
  ["03", "Review", () => false],
]

export default function Submit() {
  const [state, setState] = useState<"idle" | "sending" | "received">("idle")
  const [error, setError] = useState("")
  const [filled, setFilled] = useState<Filled>({ id: "", name: "", category: "", context: false })
  // the ID is checked as it is typed: how many of the 64 characters are there, and whether any is not lowercase hex
  const body = filled.id.replace(/^0x/, "")
  const hex = filled.id === "" ? { state: "idle", word: "0x followed by 64 lowercase hex characters" }
    : HEX.test(filled.id) ? { state: "ok", word: "Valid program ID format" }
    : !filled.id.startsWith("0x") ? { state: "bad", word: "Must start with 0x" }
    : /[^a-f0-9]/.test(body) ? { state: "bad", word: /[A-F]/.test(body) ? "Use lowercase hex characters only" : "Only 0 to 9 and a to f are allowed after 0x" }
    : { state: "bad", word: `${body.length} of 64 hex characters` }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const item: Record<string, string | number> = {}
    for (const [key, value] of fields.entries()) {
      const text = String(value).trim()
      if (text) item[key] = key === "referendum_index" ? Number(text) : text
    }
    if (!!item.signature !== !!item.signer_address) return setError("Provide both the signer and signature, or leave both blank.")
    setState("sending")
    setError("")
    try {
      const response = await fetch(origin + "/intake/listings", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item), credentials: "omit", referrerPolicy: "no-referrer",
      })
      if (response.status === 202 && (await response.json()).received_at) return setState("received")
      setError(response.status === 429 ? "Submission limit reached. Try again in an hour." : response.status === 400
        ? "Check your program ID, HTTPS links and optional signature." : "Intake did not confirm receipt. Please try again later.")
    } catch { setError("Could not reach intake. Your entries are still here.") }
    setState("idle")
  }
  return <Shell wide={false}>
    <Crumb items={[["Board", "/board"], "Submit"]} />
    <div className="listing">
      <PageMeta title="List a Vara program or grant deliverable" canonical="/submit" />
      <h1 className="font-display text-[clamp(40px,6vw,64px)] leading-[.94]">List a Vara program<span className="hidden md:inline"> or grant deliverable</span></h1>
      <p className="mt-3 max-w-[60ch] text-[15px] text-bone-2">For a grant, include the OpenGov referendum number.</p>
      {state !== "received" && <ol className="my-5 flex flex-wrap gap-1.5 font-mono text-[12px]" aria-label="Steps">
        {STEPS.map(([num, label, done]) => { const ok = done(filled); return (
          <li key={num}>
            <a href={`#listing-${num}`} data-done={ok} className="inline-flex min-h-9 items-center gap-1.5 border-b border-border px-2 text-bone-2 hover:border-bone-3 hover:text-bone data-[done=true]:border-bone data-[done=true]:text-bone">
              <span className="num">{num}</span>{label}{ok && <><Check size={13} weight="light" aria-hidden /><span className="sr-only">, filled in</span></>}
            </a>
          </li>
        ) })}
      </ol>}
      {state === "received" ? <div role="status" className="border-y py-6">
        <h2 className="text-2xl">Received for review</h2><p className="my-3">Your submission is private. Nothing has been published.</p>
        <Link className="underline" to="/board">Return to the board</Link>
      </div> : <form onSubmit={submit} onChange={(event) => { const f = new FormData(event.currentTarget); setFilled({ id: String(f.get("program_id") ?? ""), name: String(f.get("name") ?? "").trim(), category: String(f.get("category") ?? ""), context: ["repo", "url", "referendum_index"].some((k) => String(f.get(k) ?? "").trim()) }) }}>
        <fieldset id="listing-01" className="scroll-mt-4" disabled={state === "sending"}>
          <legend>01 Program</legend>
          <label>Program ID<input required name="program_id" pattern="0x[a-f0-9]{64}" title="0x followed by 64 lowercase hexadecimal characters" placeholder="0x…" aria-describedby="program-format" aria-invalid={filled.id !== "" && !HEX.test(filled.id)} spellCheck={false} autoCapitalize="off" autoComplete="off" />
            <small id="program-format" aria-live="polite" data-state={hex.state}>{hex.word}</small></label>
          <div className="listing-pair">
            <label>Program name<input required name="name" maxLength={80} pattern=".*\S.*" /></label>
            <label>Category<select required name="category" defaultValue=""><option disabled value="">Choose a category</option>{categories.map(c => <option key={c} value={c}>{c === "defi" ? "DeFi" : c === "infra" ? "Infrastructure" : c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
          </div>
        </fieldset>
        <fieldset id="listing-02" className="scroll-mt-4" disabled={state === "sending"}>
          <legend>02 Context, optional</legend>
          <div className="listing-pair">{[["repo","Repository"],["url","Project website"]].map(([key,label]) =>
            <label key={key}>{label}<input name={key} type="url" pattern="https://.+" maxLength={2048} placeholder="https://" /></label>)}</div>
          <label>Referendum number<input name="referendum_index" type="number" min="0" max="4294967295" step="1" /></label>
          <details><summary>Include an existing signature</summary>
            <p>Only the format is checked. A signature does not verify ownership here. Never enter a private key or seed phrase.</p>
            <label>Signer address<input name="signer_address" autoComplete="off" placeholder="SS58 or 0x account ID" /></label>
            <label>Signature<input name="signature" autoComplete="off" pattern="0x[a-fA-F0-9]{128}([a-fA-F0-9]{2})?" placeholder="0x followed by 128 or 130 hex characters" /></label>
          </details>
        </fieldset>
        <fieldset id="listing-03" className="scroll-mt-4 !gap-2">
          <legend>03 Review</legend>
          {filled.name && <strong className="font-medium">{filled.name}</strong>}
          {filled.id && <code className="text-[13px]">{filled.id}</code>}
          <p>Editors review submissions privately. Accepted programs appear on the watchlist and grant details appear as declarations. Listing does not imply endorsement.</p>
        </fieldset>
        {error && <p role="alert" className="text-context">{error}</p>}
        <button className="ab-button primary" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Submit for review"}<ArrowRight weight="light" size={18} /></button>
      </form>}
    </div>
  </Shell>
}
