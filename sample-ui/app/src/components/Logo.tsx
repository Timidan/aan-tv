import { Coin } from "./vara"

const FILES: Record<string, string> = { Ethereum: "ethereum.svg", WETH: "ethereum.svg", USDC: "usdc.svg", "Coinbase Exchange": "coinbase.png", Gate: "gate.svg" }

/** The real mark of a token or a service. `alone` when no name stands beside it; `slot` keeps its place in a list where a mark is missing.
 *  Give it a token's symbol only when the bridge made that token: anybody can call a token "USDC". */
export function Logo({ of, size = 20, alone, slot }: { of: string; size?: number; alone?: boolean; slot?: boolean }) {
  if (of === "WVARA" || of === "VARA") return <Coin colour named={!alone} size={size} />
  const file = FILES[of]
  if (file) return <img className="lk-mark" src={`/logos/${file}`} width={size} height={size} loading="lazy" alt={alone ? of : ""} data-tip={alone ? of : undefined} style={{ borderRadius: file === "coinbase.png" ? "24%" : undefined }} />
  return slot ? <span className="lk-mark" aria-hidden style={{ width: size, height: size }} /> : null
}
