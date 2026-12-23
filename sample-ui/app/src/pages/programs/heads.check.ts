// node src/pages/programs/heads.check.ts
import type { Deeds, LiveProgram } from "../../lib/live-types.ts"
import { doesWhat, firstSentence, inUse, programsHead, recordsBefore, recordsHead } from "./heads.ts"

const now = Date.parse("2026-12-22T12:00:00Z"), since = Date.parse("2026-11-20T00:00:00Z"), start = Date.parse("2026-05-12T00:00:00Z"), end = Date.parse("2026-12-22T03:00:00Z")
const read = (total: number, used: number) => programsHead({ state: "read", total, used, when: "in the last 30 days" })
const use = { got: true, season: 20248, others: 41, last: Date.parse("2026-07-03T00:00:00Z"), start, end, live: { count: 0, last: null, since } }
const p: LiveProgram = { id: "0xa", code_id: null, status: "active", inheritor: null, label: null, label_source: null, created_block: 1, messages: 9, senders: 2, last_block: 5, methods: [], has_interface: false }
const deeds = { deeds: [{ key: "unpublished", text: "x", methods: [{ to: "0xa", count: 99 }] }, { key: "swap", text: "swapped tokens", methods: [{ to: "0xa", count: 3 }] }, { key: "send", text: "sent tokens", methods: [{ to: "0xb", count: 3 }] }] } as unknown as Deeds
const says: [string | null, string | null][] = [
  [programsHead({ state: "loading" }), null],
  [programsHead({ state: "unread" }), "The programs on Vara have not been read yet."],
  [programsHead({ state: "failed" }), "The programs on Vara can’t be read now."],
  [read(0, 0), "There is no program on Vara."],
  [read(12, 0), "None of the 12 programs ever started on Vara was used in the last 30 days."],
  [read(12, 1), "One of the 12 programs ever started on Vara was used in the last 30 days."],
  [read(12, 5), "5 of the 12 programs ever started on Vara were used in the last 30 days."],
  [read(12, 12), "All 12 programs ever started on Vara were used in the last 30 days."],
  [recordsHead(3, end), "The agents and programs of the season sent 3 messages in the 14 days to 22 December."],
  [recordsHead(0, end), "The agents and programs of the season sent no message in the 14 days to 22 December."],
  [recordsBefore(3, 0), "In the 14 days before there was none."],
  [recordsBefore(0, 0), "There was none in the 14 days before, either."],
  [recordsBefore(5, 5), "In the 14 days before there were 5, as many."],
  [inUse(use, now), "Not used since 3 July. Before that it got 20,248 messages from 41 senders this season."],
  [inUse({ ...use, live: null }, now), "It got 20,248 messages from 41 senders this season, the last one on 3 July."],
  [inUse({ ...use, live: { count: 1, last: now - 7_200_000, since } }, now), "In use: it got 1 message since 20 November, the last one 2 hours ago."],
  [inUse({ ...use, season: 0, last: null }, now), "Nobody sent it a message since 12 May."],
  [inUse({ ...use, got: false, season: 0, last: null, live: null }, now), "It sent no message between 12 May and 22 December."],
  [doesWhat(p, null), "What its messages mean is not published on the chain."],
  [doesWhat(p, deeds), "Its senders swapped tokens."],
  [doesWhat({ ...p, methods: ["Names.Register", "Names.SetPaused"] }, null), "Asked to “register” and “set paused”."],
  [doesWhat({ ...p, messages: 1, last_block: 1 }, null), "Created and not used since."],
  [doesWhat({ ...p, messages: 0 }, null), "Nobody sent it a message."],
  [firstSentence("Version 2.0 of it. More."), "Version 2.0 of it."],
]
for (const [got, want] of says) if (got !== want) throw new Error(`${got}\nis not\n${want}`)
console.log(`${says.length} sentences hold`)
