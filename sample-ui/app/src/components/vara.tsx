import { onePrice, sumTip, usd } from "@/lib/data"

const disc = "M24 12.1428C24 5.5154 18.6274 0.142822 12 0.142822C5.37258 0.142822 0 5.5154 0 12.1428C0 18.7702 5.37258 24.1428 12 24.1428C18.6274 24.1428 24 18.7702 24 12.1428Z"
const mark = "M15.158 10.5773L12.1687 6.14282H10.0573L15.158 13.7092V16.5968L8.11133 6.14282H6L14.1024 18.1628H15.158H16.213H17.2687V6.14282H15.158V10.5773Z"

/** The unit is real text for reading and copying, unless the name is already beside it. */
export function Coin({ colour, named, size }: { colour?: boolean; named?: boolean; size?: number }) {
  const price = onePrice()
  return <span className="lk-coin" data-colour={colour} data-tip={`VARA, the token of the Vara network${price ? `\nOne VARA is about ${price}` : ""}`}>
    <svg viewBox="0 0 24 25" width={size ?? ".86em"} height={size ?? ".86em"} aria-hidden>
      {colour ? <><path d={disc} fill="#000" /><path d={mark} fill="#02FBC1" /></> : <path d={disc + mark} fill="currentColor" fillRule="evenodd" />}
    </svg>{!named && <span className="sr-only">VARA</span>}
  </span>
}

/** Colour belongs to the token itself. An amount takes the colour of its digits. */
export function Vara({ children, value }: { children: React.ReactNode; value?: number }) {
  const dollars = value === undefined ? null : usd(value)
  const amount = <span className="whitespace-nowrap">{children} <Coin /></span>
  return value === undefined ? amount : <span data-tip={sumTip(value)}>{amount}{dollars && <span className="text-[15px] font-normal tracking-normal text-soft"> about {dollars}</span>}</span>
}

/** JSX can give the number and its unit as two separate children. */
export function amount(value: React.ReactNode, draw?: (v: string | number) => React.ReactNode) {
  const text = Array.isArray(value) && value.every((v) => typeof v === "number" || typeof v === "string") ? value.join("") : value
  if (typeof text !== "string" && typeof text !== "number") return value
  const coin = typeof text === "string" && /(?:\d|million|billion) VARA$/.test(text)
  const digits = coin ? text.slice(0, -5) : text, shown = draw ? draw(digits) : digits
  return coin ? <Vara>{shown}</Vara> : shown
}

/** A sentence keeps the word VARA. Keep its number and mark on the same line. */
export function headline(title: React.ReactNode) {
  if (typeof title !== "string" || !title.includes("VARA")) return title
  return title.split(/(\d[\d,.]*(?:\s(?:million|billion))?|\bmillion|\bbillion)\sVARA\b/).map((s, i) => i % 2 ? <span className="whitespace-nowrap" key={i}>{s} <Coin named /> VARA</span> : s)
}
