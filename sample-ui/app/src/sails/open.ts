// Loaded only when someone opens the tool: @gear-js/api, sails-js and @polkadot/* come with it.
import { GearApi, ReplyCode } from "@gear-js/api"
import { AbstractArray, AbstractInt, bool, Enum, Null, Option, Raw, Result, Struct, Text } from "@polkadot/types-codec"
import type { Codec } from "@polkadot/types-codec/types"
import { hexToU8a, u8aToHex } from "@polkadot/util"
import { decodeAddress } from "@polkadot/util-crypto"
import { SailsService } from "sails-js"
import { InterfaceId, SailsIdlParser, SailsMessageHeader } from "sails-js/parser"
import type { IIdlDoc, IServiceIdent, TypeDecl } from "sails-js/types"
import { toArg } from "./form.ts"
import type { Answer, Field, Hex, Method, Named, Plain, Tool, Value } from "./types.ts"

const NODE = "wss://rpc.vara.network", WAIT = 20_000
const ZERO: Hex = `0x${"0".repeat(64)}`
const AWAY = "The public Vara node could not be reached. Check your connection and try again.", LOST = /disconnected|not connected/i

/** The parser unpacks itself with `Buffer.from(text, "base64")`, once, before its first await. Browsers have no Buffer, so it gets
 *  that one call and no more: a half Buffer left behind would mislead other libraries. */
async function newParser() {
  const parser = new SailsIdlParser(), all = globalThis as { Buffer?: unknown }, missing = !all.Buffer
  if (missing) all.Buffer = { from: (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) }
  let ready: Promise<void>
  try { ready = parser.init() } finally { if (missing) delete all.Buffer }
  await ready
  return parser
}

const id = (what: "address" | "message" | "code" | "hash", bytes = 32): Field => ({ kind: "hex", what, bytes })
const KNOWN: Record<string, Field> = { bool: { kind: "flag" }, String: { kind: "text" }, "()": { kind: "group", fields: [] }, ActorId: id("address"), MessageId: id("message"), CodeId: id("code"), H256: id("hash"), H160: id("hash", 20) }

/** The most fields one method gets. Types inside types multiply, so a short interface could otherwise freeze the page. */
const MOST = 500
/** `made` counts the fields of one method. */
function fieldOf(type: TypeDecl, service: SailsService, made: { n: number }, above: string[] = []): Field {
  made.n++
  const inner = (t: TypeDecl) => fieldOf(t, service, made, [...above, name])
  const named = (list: { name?: string; type: TypeDecl }[]): Named[] => list.map((f) => ({ name: f.name ?? "", field: inner(f.type) }))
  const name = typeof type === "string" ? type : type.kind === "named" ? type.name + (type.generics?.length ? `<${JSON.stringify(type.generics)}>` : "") : type.kind
  if (KNOWN[name]) return KNOWN[name]
  const number = /^(?:([ui])|U|NonZeroU)(8|16|32|64|128|256)$/.exec(name)
  if (number) return { kind: "number", bits: Number(number[2]), signed: number[1] === "i" }
  const json: Field = { kind: "json", type: name }
  if (typeof type === "string" || type.kind === "generic" || made.n > MOST) return json
  if (type.kind === "tuple") return { kind: "group", fields: type.types.map((t, i) => ({ name: type.types.length > 1 ? "" : String(i), field: inner(t) })) }
  if (type.kind === "slice" || type.kind === "array") {
    const length = type.kind === "array" ? type.len : null
    if (type.item === "u8") return { kind: "hex", what: "bytes", bytes: length }
    if (length !== null && length > 256) return json
    const before = made.n, of = inner(type.item)
    made.n += Math.max((length ?? 1) - 1, 0) * (made.n - before)
    return made.n > MOST ? json : { kind: "list", of, length }
  }
  if (type.name === "Option") return { kind: "maybe", of: inner(type.generics![0]) }
  if (type.name === "Result") return { kind: "choice", options: ["Ok", "Err"].map((name, i) => ({ name, fields: named([{ type: type.generics![i] }]) })) }
  const found = service.typeResolver.resolveNamed(type)
  // A type that holds itself has no end as a form, so it is asked for as JSON.
  if (!found || above.includes(name) || above.length > 12) return json
  if (found.kind === "alias") return inner(found.target)
  if (found.kind === "struct") return { kind: "group", fields: named(found.fields) }
  return { kind: "choice", options: found.variants.map((v) => ({ name: v.name, fields: named(v.fields) })) }
}

/** The library's own toJSON turns large numbers into hex, so the answer is read piece by piece. */
export function plain(c: Codec): Plain {
  if (c instanceof Option) return c.isNone ? null : plain(c.unwrap())
  if (c instanceof Enum) return c.value instanceof Null ? c.type : { [c.type]: plain(c.value) }
  if (c instanceof Struct) return Object.fromEntries([...c.entries()].map(([k, v]) => [String(k), plain(v as Codec)]))
  if (c instanceof AbstractArray) return [...c].map((x) => plain(x as Codec))
  if (c instanceof AbstractInt) { const n = c.toBigInt(); return n >= -9007199254740991n && n <= 9007199254740991n ? Number(n) : n }
  if (c instanceof bool) return c.isTrue
  if (c instanceof Text) return c.toString()
  if (c instanceof Null) return null
  if (c instanceof Raw) return c.toHex()
  return c.toJSON() as Plain
}

const text = (v: Plain) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x))
/** An error's name in plain words: VaultNotFound is "vault not found". */
function words(error: Plain): string {
  if (typeof error === "string") return /^[A-Z][A-Za-z0-9]*$/.test(error) ? error.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase() : error
  if (error && typeof error === "object" && !Array.isArray(error)) return Object.entries(error).map(([k, v]) => `${words(k)} (${typeof v === "string" ? v : text(v)})`).join(", ")
  return text(error)
}
const refused = (error: string) => `The program answered with an error: ${error.trim().replace(/\.$/, "")}.`

/** Why a program failed: the error its interface names, else its own words. */
function failure(entry: Entry, code: Uint8Array, payload: Hex): string {
  const reason = new ReplyCode(code).errorReason
  if (!reason.isExecution) return reason.isUnavailableActor ? "This program is not running, so it cannot answer." : "The program could not finish its answer."
  const stop = reason.executionReason
  if (stop.isRanOutOfGas) return "This needs more work than one block allows, so the program could not finish."
  if (stop.isMemoryOverflow || stop.isStackLimitExceeded) return "The program ran out of memory before it could answer."
  if (!stop.isUserspacePanic) return "The program stopped with an error and did not say why."
  try { const error = entry.readError(payload); if (error !== undefined) return refused(words(error)) } catch { /* not an error it names */ }
  const text = new TextDecoder().decode(hexToU8a(payload)), said = /panicked with '(.*)'/s.exec(text)?.[1] ?? text
  return said.trim() && !/[\p{Cc}\ufffd]/u.test(said.replace(/\s/g, " ")) ? refused(said) : "The program stopped with an error and did not say why."
}

const fromKG = (text: string): Hex => {
  try { return u8aToHex(decodeAddress(text, false, 137)) } catch { throw new Error(`The address ${text.slice(0, 6)}...${text.slice(-4)} has a mistake in it. Copy it again.`) }
}

type Entry = { method: Method; encode(values: Value[]): Hex; read(payload: Hex): Codec; readError(payload: Hex): Plain | undefined }

/** Every question and order in an interface, those of a service's base services included. */
export async function read(idl: string): Promise<Entry[]> {
  const doc: IIdlDoc = (await newParser()).parse(idl), entries: Entry[] = []
  const hash = (s: IServiceIdent) => InterfaceId.from(s.interface_id!).asU64(), unitOf = (ident: IServiceIdent) => doc.services?.find((s) => hash(s) === hash(ident))
  const add = (ident: IServiceIdent, route: number, label: string, path: string) => {
    const unit = unitOf(ident)
    if (!unit) throw new Error(`The published interface does not describe its service ${ident.name}.`)
    const service = new SailsService(unit, undefined, undefined, route, unitOf)
    for (const func of unit.funcs ?? []) {
      const kind = func.kind === "query" ? "question" : "order"
      const made = { n: 0 }, args = (func.params ?? []).map((p) => ({ name: p.name, type: p.type, field: fieldOf(p.type, service, made) }))
      const about = func.docs?.join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n") || null
      const header = SailsMessageHeader.v1(InterfaceId.from(unit.interface_id!), func.entry_id ?? 0, route).toBytes()
      // sails-js names a type like Pair<u16> in a way its own registry cannot find in encodePayload. The name it uses inside fields works everywhere.
      const typed = (types: TypeDecl[], value: unknown) => service.registry.createType(`([u8; 16], ${types.map((t) => service.typeResolver.getTypeDeclString(t, {}, "field")).join(", ")})`, value)
      const decode = (type: TypeDecl, payload: Hex) => {
        const [, value] = typed([type], payload) as unknown as [Codec, Codec]
        // An answer starts like its question: two letters, the version, the length, the interface and the entry.
        if (payload.slice(0, 30) !== u8aToHex(header).slice(0, 30) || 16 + value.encodedLength !== payload.length / 2 - 1) throw new Error("not this method's answer")
        return value
      }
      entries.push({
        method: { key: `${path}/${func.name}`, service: label, name: func.name, kind, args: args.map(({ name, field }) => ({ name, field })), about },
        encode: (values) => {
          const given = args.map((a, i) => toArg(a.field, values[i], fromKG))
          try { return given.length ? typed(args.map((a) => a.type), [header, ...given]).toHex() : u8aToHex(header) } catch { throw new Error("One of the values does not fit what this program asks for. Check each one.") }
        },
        read: (payload) => decode(func.output, payload),
        readError: (payload) => func.throws ? plain(decode(func.throws, payload)) : undefined,
      })
    }
    for (const base of unit.extends ?? []) add(base, route, base.name, `${path}/${base.name}`)
  }
  for (const s of doc.program?.services ?? []) add(s, s.route_idx ?? 0, s.route ?? s.name, s.route ?? s.name)
  return entries
}

/** The parts of a VARA amount: 1 VARA is 10^12. */
function amount(vara: string): bigint {
  const [, whole, part = ""] = /^(\d+)(?:\.(\d{1,12}))?$/.exec(vara.trim() || "0") ?? []
  if (!whole) throw new Error("Use an amount of VARA like 1.5, with at most 12 digits after the point.")
  return BigInt(whole + part.padEnd(12, "0"))
}

/** Settles with the work, after 20 seconds, or when the reader walks away. */
function inTime<T>(work: Promise<T>, late: () => string, signal?: AbortSignal): Promise<T> {
  let timer: ReturnType<typeof setTimeout>, left: () => void
  return Promise.race([work, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(late())), WAIT)
    signal?.addEventListener("abort", left = () => reject(signal.reason))
  })]).finally(() => { clearTimeout(timer); signal?.removeEventListener("abort", left) })
}

export async function open(program: Hex, code: Hex): Promise<Tool> {
  const response = await fetch(`/v1/live/codes/${code}/idl`, { signal: AbortSignal.timeout(WAIT) }).catch(() => { throw new Error("The server could not be reached.") })
  if (!response.ok) throw new Error(response.status === 404 ? "This program has not published an interface." : "The server could not give the interface.")
  const text = await response.text(), found = await read(text).catch(() => { throw new Error("The published interface could not be understood.") })
  const entries = new Map(found.map((e) => [e.method.key, e]))

  let api: GearApi | null = null, joined: Promise<GearApi> | null = null, closed = false
  const drop = () => { api?.disconnect().catch(() => {}); api = joined = null }
  // One connection for the tool. It starts now, and a failed one is tried again with the next question.
  const join = () => joined ??= (async () => {
    const mine = api = new GearApi({ providerAddress: NODE })
    try { return await mine.isReadyOrError } catch { if (api === mine) drop(); throw new Error(AWAY) }
  })() as Promise<GearApi>
  join().catch(() => {})

  return {
    methods: [...entries.values()].map((e) => e.method),
    async run(key, values, { from = ZERO, vara = "", signal } = {}): Promise<Answer> {
      signal?.throwIfAborted()
      let asked: Hex | null = null, block: number | null = null, there = false
      try {
        const entry = entries.get(key)
        if (!entry) throw new Error("This program has no such method.")
        const payload = asked = entry.encode(values), value = entry.method.kind === "order" ? amount(vara) : 0n
        if (closed) throw new Error("The tool was closed. Open it again.")
        return await inTime((async (): Promise<Answer> => {
          const node = await join()
          there = true
          const at = await node.rpc.chain.getFinalizedHead()
          const now = block = (await node.rpc.chain.getHeader(at)).number.toNumber()
          // the dry run does not look at what the sender holds
          if (value && from !== ZERO) {
            const { data } = await node.query.system.account.at(at, from) as unknown as { data: Record<"free" | "reserved" | "frozen", { toBigInt(): bigint }> }
            const held = data.frozen.toBigInt() - data.reserved.toBigInt()
            if (data.free.toBigInt() - (held > 0n ? held : 0n) < value) return { ok: false, why: `The sender has less than ${vara.trim()} VARA to spend, so it could not send that much.`, block: now, asked: payload }
          }
          const reply = await node.message.calculateReply({ origin: from, destination: program, payload, value, at: at.toHex() }).catch(async (error: Error) => {
            if (LOST.test(error.message)) throw error
            const stored = await node.query.gearProgram.programStorage(program) as unknown as { isSome: boolean; unwrap(): { isActive: boolean } }
            throw new Error(stored.isSome && stored.unwrap().isActive ? "The public Vara node could not try this. Check what you filled in and try again." : "This program is not running, so it cannot answer.")
          })
          const answered = reply.payload.toHex()
          if (!reply.code.isSuccess) return { ok: false, why: failure(entry, reply.code.toU8a(), answered), block: now, asked: payload }
          let result: Codec
          try { result = entry.read(answered) } catch { return { ok: false, why: "The program answered, but not in the way its published interface describes.", block: now, asked: payload } }
          if (result instanceof Result && result.isErr) return { ok: false, why: refused(words(plain(result.asErr))), block: now, asked: payload }
          return { ok: true, value: plain(result instanceof Result ? result.asOk : result), block: now, asked: payload, answered }
        })(), () => there ? "The public Vara node took longer than 20 seconds to answer. Try again." : AWAY, signal)
      } catch (error) {
        if (signal?.aborted) throw signal.reason
        const why = error instanceof Error ? error.message : String(error)
        return { ok: false, why: LOST.test(why) ? AWAY : why, block, asked }
      }
    },
    close() { closed = true; drop() },
  }
}
