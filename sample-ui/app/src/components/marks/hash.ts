/** Deterministic seeds for generated identity marks. On-chain ids (0x + 64 hex) give their own 32 bytes;
 * anything else is hashed with FNV-1a and expanded with mulberry32. The same id always draws the same mark. */
export function seed(id: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}
export function rng(id: string) {
  let a = seed(id)
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function bytes(id: string): number[] {
  const hex = /^0x[0-9a-f]{64}/i.test(id) ? id.slice(2, 66) : null
  if (hex) return Array.from({ length: 32 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16))
  const r = rng(id)
  return Array.from({ length: 32 }, () => Math.floor(r() * 256))
}
