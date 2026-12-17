/* Public explorers for what AAN-TV records, and the one reading of raw payload bytes the message page needs. */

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
/** Vara's own explorer for blocks, extrinsics, accounts and referenda (verified against explorer.vara.network);
 *  program and message IDs open in Gear IDEA because explorer.vara.network exposes list pages only for those. */
const VE = "https://explorer.vara.network"
export const varaExplorer = {
  block: (n: number | string) => `${VE}/block/${n}`,
  extrinsic: (block: number | string, index: number) => `${VE}/extrinsic/${block}-${index}`,
  account: (id: string) => `${VE}/account/${id}`,
  program: (id: string) => idea.program(id),
  message: (id: string) => idea.message(id),
  referendum: (index: number | string) => `${VE}/referenda/${index}`,
}
export const subsquare = { referendum: (index: number | string) => `https://vara.subsquare.io/referenda/${index}` }
/** HexKit, a separate tool by the same author, opens the same message or program in its Vara investigation tools. */
export const HEXKIT_NOTE = "HexKit is a separate tool by the same author"
export const hexkit = {
  /** A block-extrinsic reference ("36630504-1") or a message id; HexKit looks message ids up in Gear IDEA, whose index lags. */
  message: (ref: string) => `https://www.hexkit.app/vara/transactions?tool=message&id=${encodeURIComponent(ref)}`,
  program: (id: string) => `https://www.hexkit.app/vara/transactions?tool=program&program=${id}`,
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
