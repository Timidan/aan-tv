import type { Field, Hex, Named, Value } from "./types.ts"

/** An empty answer for a field. */
export function blank(field: Field): Value {
  switch (field.kind) {
    case "flag": return false
    case "maybe": return null
    case "choice": return pick(field, field.options[0]?.name ?? "")
    case "list": return Array.from({ length: field.length ?? 0 }, () => blank(field.of))
    case "group": return field.fields.map((f) => blank(f.field))
    default: return ""
  }
}
/** A choice switched to one of its options, with that option's fields empty. */
export const pick = (field: Extract<Field, { kind: "choice" }>, name: string): Value =>
  ({ pick: name, values: field.options.find((o) => o.name === name)?.fields.map((f) => blank(f.field)) ?? [] })

const inside = (fields: Named[], values: Value[]) => fields.map((f, i) => wrong(f.field, values[i])).find(Boolean) ?? null

/** What is wrong with a value and how to fix it, or null. For a group, a list or a choice it is the first thing wrong inside. */
export function wrong(field: Field, value: Value): string | null {
  const text = typeof value === "string" ? value.trim() : ""
  switch (field.kind) {
    case "text": return typeof value === "string" ? null : "Write some text"
    case "flag": return typeof value === "boolean" ? null : "Choose yes or no"
    case "number": {
      const top = 2n ** BigInt(field.signed ? field.bits - 1 : field.bits) - 1n, low = field.signed ? -top - 1n : 0n
      const whole = /^-?\d+$/.test(text), n = whole ? BigInt(text) : 0n
      if (whole && n >= low && n <= top) return null
      if (!text) return "Fill in a whole number, for example 1"
      if (whole) return field.signed ? `Use a whole number from ${low.toLocaleString("en")} to ${top.toLocaleString("en")}` : `Use a whole number up to ${top.toLocaleString("en")}`
      return "Use a whole number, digits only"
    }
    case "hex": {
      const id = { address: "an address", program: "a program address", message: "a message id", code: "a code id", hash: "a hash", bytes: "" }[field.what]
      const kG = field.what === "address" || field.what === "program"
      if (kG && /^kG[1-9A-HJ-NP-Za-km-z]{47}$/.test(text)) return null
      if (field.bytes === null) return /^(0x([0-9a-f]{2})*)?$/i.test(text) ? null : "Use 0x and then pairs of 0 to 9 and a to f"
      if (/^0x[0-9a-f]*$/i.test(text) && text.length === 2 + field.bytes * 2) return null
      return id ? `Paste ${id}: 0x and ${field.bytes * 2} characters${kG ? ", or one that starts with kG" : ""}` : `Use 0x and then ${field.bytes * 2} characters, 0 to 9 and a to f`
    }
    case "maybe": return value === null ? null : wrong(field.of, value)
    case "choice": {
      const now = value && typeof value === "object" && !Array.isArray(value) ? value : null, option = field.options.find((o) => o.name === now?.pick)
      return now && option ? inside(option.fields, now.values) : "Choose one"
    }
    case "list":
      if (!Array.isArray(value)) return "Add an entry"
      if (field.length !== null && value.length !== field.length) return `Fill in exactly ${field.length} entries`
      return value.map((v) => wrong(field.of, v)).find(Boolean) ?? null
    case "group": return Array.isArray(value) && value.length === field.fields.length ? inside(field.fields, value) : "Fill in every part"
    case "json":
      try { JSON.parse(text) } catch { return "Write it as JSON, with text in double quotes" }
      return /\d{16}/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, "")) ? "Put numbers with 16 digits or more in double quotes" : null
  }
}

/** One part without a name is written bare, more parts in order. */
const parts = (fields: Named[], values: Value[], id: (text: string) => Hex): unknown =>
  !fields.length ? null : fields.length === 1 && !fields[0].name ? toArg(fields[0].field, values[0], id) : fields.map((f, i) => toArg(f.field, values[i], id))

/** A value as sails-js wants it. `id` turns an address that starts with kG into hex. Throws what `wrong` says. */
export function toArg(field: Field, value: Value, id: (text: string) => Hex): unknown {
  const no = wrong(field, value)
  if (no) throw new Error(no)
  switch (field.kind) {
    // The encoder reads a plain string that starts with 0x as bytes, also where text is meant. It does not do that to a String object.
    case "text": return Object(value)
    case "flag": return value
    case "number": return BigInt((value as string).trim())
    case "hex": { const text = (value as string).trim(); return text.startsWith("kG") ? id(text) : text.toLowerCase() || "0x" }
    case "maybe": {
      if (value === null) return null
      const arg = toArg(field.of, value, id)
      // The encoder takes null and "0x" for "nothing given", so something that is there but empty goes in as bytes.
      return arg === null || arg === "0x" ? Uint8Array.of(1, 0) : arg instanceof Uint8Array ? Uint8Array.of(1, ...arg) : arg
    }
    case "choice": {
      const now = value as { pick: string; values: Value[] }
      return { [now.pick]: parts(field.options.find((o) => o.name === now.pick)!.fields, now.values, id) }
    }
    case "list": return (value as Value[]).map((v) => toArg(field.of, v, id))
    case "group": return parts(field.fields, value as Value[], id)
    case "json": return JSON.parse(value as string)
  }
}
