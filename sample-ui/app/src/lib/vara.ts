/* Public explorers for what AAN-TV records, and the two readings of raw chain bytes the message page needs. */

/** Subscan for blocks, extrinsics and accounts; Gear IDEA for messages and programs (Subscan has no Gear pages). */
export const subscan = {
  block: (n: number | string) => `https://vara.subscan.io/block/${n}`,
  extrinsic: (block: number | string, index: number) => `https://vara.subscan.io/extrinsic/${block}-${index}`,
  account: (id: string) => `https://vara.subscan.io/account/${id}`,
}
const NODE = "?node=wss%3A%2F%2Frpc.vara.network"
export const idea = {
  message: (id: string) => `https://idea.gear-tech.io/messages/${id}${NODE}`,
  program: (id: string) => `https://idea.gear-tech.io/programs/${id}${NODE}`,
}

const bytesOf = (hex: string) => Uint8Array.from(hex.replace(/^0x/, "").match(/../g) ?? [], (b) => parseInt(b, 16))
/** A SCALE compact integer at `at`: the value and the bytes it took. */
const compact = (b: Uint8Array, at: number): [number, number] => {
  const mode = b[at]! & 3
  if (mode === 0) return [b[at]! >> 2, 1]
  if (mode === 1) return [(b[at]! | (b[at + 1]! << 8)) >> 2, 2]
  if (mode === 2) return [(b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 2, 4]
  const len = (b[at]! >> 2) + 4
  let v = 0
  for (let i = 0; i < len; i++) v += b[at + 1 + i]! * 2 ** (8 * i)
  return [v, 1 + len]
}
const littleEndian = (b: Uint8Array, at: number, len: number) => { let v = 0n; for (let i = len - 1; i >= 0; i--) v = (v << 8n) | BigInt(b[at + i]!); return v }

/** "Service.Method" from the front of a Sails payload: two SCALE strings of identifier characters, else null. */
export const sailsRoute = (payloadHex: string) => {
  const b = bytesOf(payloadHex)
  const parts: string[] = []
  let at = 0
  for (let k = 0; k < 2; k++) {
    if (at >= b.length) return null
    const [len, used] = compact(b, at)
    at += used
    if (len === 0 || len > 64 || at + len > b.length) return null
    const s = String.fromCharCode(...b.slice(at, at + len))
    at += len
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(s)) return null
    parts.push(s)
  }
  return parts.join(".")
}

/** The arguments of a gear.sendMessage call, read from the raw signed extrinsic: payload, gas limit and value follow
 *  the destination. */
// ponytail: locates the args by searching for the destination bytes instead of parsing the signature envelope;
// decode in core capture with extrinsic.toHuman() and drop this.
export const sendMessageArgs = (extrinsicHex: string, destination: string) => {
  const hex = extrinsicHex.replace(/^0x/, "").toLowerCase()
  const dest = destination.replace(/^0x/, "").toLowerCase()
  const i = hex.indexOf(dest)
  if (i < 0) return null
  const b = bytesOf(hex.slice(i + dest.length))
  const [len, used] = compact(b, 0)
  let at = used
  if (at + len + 24 > b.length) return null
  const payload = "0x" + Array.from(b.slice(at, at + len), (x) => x.toString(16).padStart(2, "0")).join("")
  at += len
  const gas_limit = littleEndian(b, at, 8).toString()
  const value_raw = littleEndian(b, at + 8, 16).toString()
  return { payload, gas_limit, value_raw }
}
