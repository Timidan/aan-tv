import { useState, type FormEvent } from "react"
import { Shell, PageMeta } from "@/Shell"
import { A, Button, Copy, Field, Fold, PageHead, Panel } from "@/look"
import { categories } from "@/lib/board"
import { short } from "@/lib/data"

const origin = (import.meta.env.VITE_INTAKE_ORIGIN ?? "").replace(/\/$/, "")
const HEX = /^0x[a-f0-9]{64}$/
type Filled = { id: string; name: string; category: string; repo: string; url: string; vote: string }
/** The text `listingSignMessage` in core/src/explorer/signatures.ts expects, line for line: change both together. */
const toSign = (f: Filled) => `AAN-TV Listing v1\nprogram_id: ${f.id}\nname: ${f.name}\ncategory: ${f.category}\nrepo: ${f.repo}\nurl: ${f.url}\nreferendum_index: ${f.vote && Number(f.vote)}`
/* What was typed stays in this tab until it is sent, so that a reload or a look at another page loses nothing. A signature is never kept. */
const KEPT = "aan-listing", kept = (): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem(KEPT) ?? "{}") } catch { return {} } }
const keep = (f: FormData | null) => { try { if (!f) return sessionStorage.removeItem(KEPT); f.delete("signer_address"); f.delete("signature"); sessionStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(f))) } catch { /* it is then only on the page */ } }
const WORD = (c: string) => (c === "defi" ? "DeFi" : c === "infra" ? "Infrastructure" : c[0].toUpperCase() + c.slice(1))

export default function Submit() {
  const [state, setState] = useState<"idle" | "sending" | "received">("idle")
  const [error, setError] = useState("")
  const [was] = useState(kept), [left, setLeft] = useState(!!was.program_id)
  const [filled, setFilled] = useState<Filled>({ id: was.program_id ?? "", name: was.name ?? "", category: was.category ?? "", repo: was.repo ?? "", url: was.url ?? "", vote: was.referendum_index ?? "" })
  // the ID is checked as it is typed: how many of the 64 characters are there, and whether any does not belong there
  const body = filled.id.replace(/^0x/, "")
  const ok = HEX.test(filled.id), begun = "0x".startsWith(filled.id), wrong = !begun && !/^0x[a-f0-9]{0,64}$/.test(filled.id), hex = begun ? "0x and then 64 characters, 0 to 9 and a to f"
    : ok ? "Address format matches."
    : !filled.id.startsWith("0x") ? "It must start with 0x"
    : /[^a-f0-9]/.test(body) ? "After 0x only 0 to 9 and a to f"
    : `${body.length} of 64 characters`
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === "sending") return
    const fields = new FormData(event.currentTarget)
    const item: Record<string, string | number> = {}
    for (const [key, value] of fields.entries()) {
      const text = String(value).trim()
      if (text) item[key] = key === "referendum_index" ? Number(text) : text
    }
    if (!!item.signature !== !!item.signer_address) {
      const missing = event.currentTarget.elements.namedItem(item.signature ? "signer_address" : "signature") as HTMLInputElement
      missing.closest("details")!.open = true; missing.focus()
      return setError("Enter both the wallet address and signature, or leave both blank.")
    }
    setState("sending")
    setError("")
    try {
      const response = await fetch(origin + "/intake/listings", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item), credentials: "omit", referrerPolicy: "no-referrer",
      })
      if (response.status === 202 && (await response.json()).received_at) { keep(null); return setState("received") }
      setError(response.status === 429 ? "Too many were sent from here. Try again in an hour." : response.status === 400
        ? "It was not accepted. Check the address, the links and the signature." : "It is not certain that it arrived. Try again later.")
    } catch { setError("It could not be sent. What you typed is still here.") }
    setState("idle")
  }
  return (
    <Shell>
      <PageMeta title="List a Vara program or grant deliverable" canonical="/submit" />
      {state === "received" ? <div role="status" tabIndex={-1} ref={(box) => box?.focus()}>
        <PageHead title="Your program has arrived." sub="An editor will look at it. Until then nothing about it is public." />
        <Button to="/programs">Back to the programs</Button>
      </div> : <>
        <PageHead title="List your program" sub="Or something you built with a grant." />
        <form onSubmit={submit} className="lk-grid" onInvalidCapture={(event) => { const fold = (event.target as Element).closest("details"); if (fold) fold.open = true }} onChange={(event) => { const f = new FormData(event.currentTarget); setFilled({ id: String(f.get("program_id") ?? ""), name: String(f.get("name") ?? "").trim(), category: String(f.get("category") ?? ""), repo: String(f.get("repo") ?? "").trim(), url: String(f.get("url") ?? "").trim(), vote: String(f.get("referendum_index") ?? "").trim() }); keep(f) }}>
          <Panel title="Your program" span={7}><div className="grid gap-5">
            <fieldset id="listing-01" className="grid min-w-0 scroll-mt-20 gap-5" aria-label="Your program">
              <label className="lk-field"><span>Address</span><input className="lk-well" required name="program_id" pattern="0x[a-f0-9]{64}" data-tip="0x and then 64 characters, 0 to 9 and a to f" placeholder="0x…" aria-describedby="program-format" aria-invalid={wrong || (left && filled.id !== "" && !ok)} defaultValue={was.program_id} onBlur={() => setLeft(true)} onChange={(event) => { const x = event.currentTarget, v = x.value.trim().toLowerCase(); if (v !== x.value) x.value = v }} spellCheck={false} autoCapitalize="off" autoComplete="off" /><small id="program-format" aria-live="polite">{hex}</small></label>
              <Field label="Name" required name="name" defaultValue={was.name} maxLength={80} pattern=".*\S.*" />
              <label className="lk-field"><span>Kind</span><select className="lk-well" required name="category" defaultValue={was.category ?? ""}><option disabled value="">Choose one</option>{categories.map((c) => <option key={c} value={c}>{WORD(c)}</option>)}</select></label>
            </fieldset>
            <fieldset id="listing-02" className="grid min-w-0 scroll-mt-20 gap-5 border-t border-[var(--rule)] pt-5">
              <legend className="float-left mb-1 w-full text-[17px] font-bold">Optional details</legend>
              {[["repo", "Its code"], ["url", "Its website"]].map(([key, label]) => <Field key={key} label={label!} name={key} defaultValue={was[key!]} type="url" pattern="https://.+" maxLength={2048} placeholder="https://" />)}
              <Field label="Vote number" hint="For work funded by the Vara treasury" name="referendum_index" defaultValue={was.referendum_index} type="number" min="0" max="4294967295" step="1" />
              <Fold summary="Sign it with your wallet">
                <p className="mb-4 max-w-[62ch]">Fill in the rest first, then sign exactly this text. The signature is checked against the wallet. It does not prove that the program is yours. Never enter a private key or a seed phrase.</p>
                <pre tabIndex={0} aria-label="The text to sign" className="lk-code whitespace-pre-wrap [overflow-wrap:anywhere]"><code>{toSign(filled)}</code></pre>
                <div className="mt-3 mb-5"><Copy text={toSign(filled)} label="Copy the text" /></div>
                <div className="grid gap-5"><Field label="Signing wallet address" name="signer_address" autoComplete="off" placeholder="kG… or 0x…" /><Field label="Signature" name="signature" autoComplete="off" pattern="0x[a-fA-F0-9]{128}([a-fA-F0-9]{2})?" placeholder="0x and then 128 or 130 characters" /></div>
              </Fold>
            </fieldset>
            <div id="listing-03" className="grid scroll-mt-20 justify-items-start gap-4">
              {error && <p role="alert" className="font-bold text-[var(--critical)]">{error}</p>}
              <Button type="submit" kind="lead" aria-disabled={state === "sending"}>{state === "sending" ? "Sending" : "Send it to the editors"}</Button>
            </div>
          </div></Panel>
          <Panel title="What happens next" span={5}>
            <ol className="grid list-decimal gap-4 pl-5 marker:font-bold">
              <li>An editor reads what you sent. Nothing about it is public yet.</li>
              <li>If accepted, it appears in <A to="/programs?show=listed">Listed programs</A>. AAN-TV counts its messages daily.</li>
              <li>Grant details appear as your own statement. A listing is not an endorsement.</li>
            </ol>
            <h3 className="mt-8 mb-3 text-[17px]">Listing preview</h3>
            {/* filled in as it is typed */}
            <p className="grid border-y border-[var(--rule)] py-4">
              <b className="[overflow-wrap:anywhere]">{ok && filled.name ? <A to={`/programs/${filled.id}`}>{filled.name}</A> : filled.name || <span className="font-normal text-soft">Its name</span>}</b><span className="text-[14px] text-soft">{filled.category ? WORD(filled.category) : "Its kind"}, {ok ? <A to={`/programs/${filled.id}`}>{short(filled.id)}</A> : "its address"}</span>
            </p>
          </Panel>
        </form>
      </>}
    </Shell>
  )
}
