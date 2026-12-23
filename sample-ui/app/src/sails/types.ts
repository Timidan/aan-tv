export type Hex = `0x${string}`

/** One thing to fill in, as the program's published interface describes it. */
export type Field =
  | { kind: "text" }
  | { kind: "flag" }
  | { kind: "number"; bits: number; signed: boolean }
  | { kind: "hex"; what: "address" | "program" | "message" | "code" | "hash" | "bytes"; bytes: number | null }
  | { kind: "choice"; options: { name: string; fields: Named[] }[] }
  | { kind: "maybe"; of: Field }
  | { kind: "list"; of: Field; length: number | null }
  | { kind: "group"; fields: Named[] }
  | { kind: "json"; type: string }
export type Named = { name: string; field: Field }

/** Numbers stay text, so that no digit is lost. `choice` is { pick, values }, `group` and `list` are arrays, an empty `maybe` is null. */
export type Value = string | boolean | null | Value[] | { pick: string; values: Value[] }

/** A question only reads and is free. An order would change something, and is only tried here, never sent. */
export type Method = { key: string; service: string; name: string; kind: "question" | "order"; args: Named[]; about: string | null }

/** What came back, as plain data: ids as text, numbers past 2^53 as bigint so that text made of digits stays text. */
export type Plain = string | number | bigint | boolean | null | Plain[] | { [name: string]: Plain }
export type Answer =
  | { ok: true; value: Plain; block: number; asked: Hex; answered: Hex }
  | { ok: false; why: string; block: number | null; asked: Hex | null }

export type Tool = {
  methods: Method[]
  run(key: string, values: Value[], options?: { from?: Hex; vara?: string; signal?: AbortSignal }): Promise<Answer>
  /** Lets go of the connection to the public Vara node. */
  close(): void
}
