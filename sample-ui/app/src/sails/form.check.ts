// ../../core/node_modules/.bin/tsx src/sails/form.check.ts
import { blank, wrong } from "./form.ts"
import { plain, read } from "./open.ts"
import type { Field, Hex, Value } from "./types.ts"

const idl = `!@sails: 2.0.0
service Base@0x0935414e05e0e7be { functions { @query Ping() -> bool; } }
service Shop@0xa5422bd73057c52a {
  extends { Base@0x0935414e05e0e7be, }
  functions {
    /// Puts a thing on the shelf.
    Put(big: U256, low: i64, who: ActorId, name: String, note: Option<String>, tag: [u8; 2], raw: Option<[u8]>, kind: Kind, pair: Pair<u16>, wrap: Wrap, many: [(u8, bool)]) -> u64;
    @query Get(id: u64) -> Option<u128>;
  }
  types {
    enum Kind { Plain, Token(ActorId), Sized { w: u8, h: u8 }, }
    struct Pair<T> { inner: T, more: Option<T>, }
    struct Wrap(u32);
  }
}
program Demo { constructors { New(); } services { Shop@0xa5422bd73057c52a, } }`

const same = (got: unknown, want: unknown, what: string) => { if (got !== want) throw new Error(`${what}\n${got}\nis not\n${want}`) }
const entries = await read(idl), of = (key: string) => entries.find((e) => e.method.key === key)!, put = of("Shop/Put")
same(entries.map((e) => `${e.method.key} ${e.method.kind}`).join(), "Shop/Get question,Shop/Put order,Shop/Base/Ping question", "methods")
same(put.method.about, "Puts a thing on the shelf.", "about")

const ids = "ab".repeat(32), top = 2n ** 256n - 1n
const values: Value[] = [String(top - 1n), "-9007199254740993", "0x" + ids, "0x41", "0x", "0xBEEF", "0x", { pick: "Sized", values: ["1", "2"] }, ["258", "0"], ["7"], [["9", true]]]
put.method.args.forEach((a, i) => same(wrong(a.field, values[i]), null, a.name))
// Written out by hand from the encoding's rules: small end first, 01 before what is given, length times four before a list.
const want = ["fe" + "ff".repeat(31), "ffffffffffffdfff", ids, "10" + "30783431", "01" + "08" + "3078", "beef", "01" + "00", "02" + "0102", "0201" + "010000", "07000000", "04" + "0901"].join("")
same(put.encode(values).slice(34), want, "encoded")
same(of("Shop/Get").encode(["18446744073709551615"]).slice(34), "f".repeat(16), "u64")
const head = of("Shop/Get").encode(["0"]).slice(0, 34)
same(plain(of("Shop/Get").read(`${head}01${"ff".repeat(16)}` as Hex)), 2n ** 128n - 1n, "a large number in an answer")

const number = (bits: number, signed = false): Field => ({ kind: "number", bits, signed })
same(wrong(number(8), "256"), "Use a whole number up to 255", "u8")
same(wrong(number(8, true), "-129"), "Use a whole number from -128 to 127", "i8")
same(wrong(number(256), String(top)) ?? wrong(number(256), String(top + 1n))?.slice(0, 25), "Use a whole number up to ", "u256")
same(wrong({ kind: "hex", what: "address", bytes: 32 }, "0x12"), "Paste an address: 0x and 64 characters, or one that starts with kG", "address")
same(wrong(number(32), ""), "Fill in a whole number, for example 1", "an empty number")

// Structs that multiply, and a wide array: past the limit they are asked for as JSON, not drawn or worked out.
const count = (f: Field): number => f.kind === "group" ? f.fields.reduce((sum, x) => sum + count(x.field), 1) : f.kind === "list" ? 1 + (f.length ?? 1) * count(f.of) : 1
const deep = Array.from({ length: 4 }, (_, i) => `struct S${i} { ${"abcdefgh".split("").map((c) => `${c}: ${i ? `S${i - 1}` : "u8"},`).join(" ")} }`).join("\n")
const hostile = await read(`!@sails: 2.0.0\nservice Big@0x3d7b5dc3a46672cb { functions { Deep(x: S3); Wide(x: [[u16; 256]; 64], name: String); } types { ${deep} } }\nprogram Demo { constructors { New(); } services { Big@0x3d7b5dc3a46672cb, } }`)
for (const e of hostile) if (e.method.args.reduce((sum, a) => sum + count(a.field), 0) > 700) throw new Error(`${e.method.key} has too many fields`)
same(hostile.find((e) => e.method.name === "Wide")!.method.args.map((a) => a.field.kind).join(), "json,text", "a wide array")
same(JSON.stringify(put.method.args.map((a) => blank(a.field))), '["","","","",null,"",null,{"pick":"Plain","values":[]},["",null],[""],[]]', "blank")
console.log("the form holds")
