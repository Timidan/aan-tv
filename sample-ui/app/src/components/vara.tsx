import { PRICE, usd } from "@/lib/data"

/** The VARA token mark in its own colours (the official token image: black disc, mint V); sized to the text it follows. */
export function VaraIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 25" className={`inline-block shrink-0 ${className}`} style={{ height: "0.85em", width: "0.85em" }} aria-hidden>
      <path d="M24 12.1428C24 5.5154 18.6274 0.142822 12 0.142822C5.37258 0.142822 0 5.5154 0 12.1428C0 18.7702 5.37258 24.1428 12 24.1428C18.6274 24.1428 24 18.7702 24 12.1428Z" fill="#000000" />
      <path d="M15.158 10.5773L12.1687 6.14282H10.0573L15.158 13.7092V16.5968L8.11133 6.14282H6L14.1024 18.1628H15.158H16.213H17.2687V6.14282H15.158V10.5773Z" fill="#02FBC1" />
    </svg>
  )
}

/** An amount of VARA: the figure, then the mark at the figure's own height; the unit is spoken for screen readers.
 *  With `value` (the amount as a number) and a quote on hand, the dollar figure follows, with its source in the title. */
export function Vara({ children, value }: { children: React.ReactNode; value?: number }) {
  const dollars = value === undefined ? null : usd(value)
  return (
    <span className="inline-flex flex-wrap items-center gap-x-[0.25em] align-baseline">
      <span className="inline-flex items-center gap-[0.25em] whitespace-nowrap">{children}<VaraIcon /></span><span className="sr-only"> VARA</span>
      {dollars && PRICE && <span className="ml-[0.1em] font-mono text-[12px] font-normal text-bone-3" title={`at $${PRICE.usd} per VARA · ${PRICE.source} · read ${PRICE.read_at.slice(11, 16)} UTC${PRICE.stale ? " · stale" : ""}`}>≈ {dollars}</span>}
    </span>
  )
}
