// node src/pages/programs/sentence.check.ts
import type { LiveMessageDetail } from "../../lib/live-types.ts"
import { deed, whatHappened } from "./sentence.ts"

const reply = { id: "0x", block: 100, payload: null, payload_size: 0, text: null, value: "0", code: "" }
const cases: [Partial<Record<keyof LiveMessageDetail, unknown>>, string][] = [
  [{ outcome: "answered", waits: 4, reply }, "The program ran it, paused 4 times and replied in the same block."],
  [{ outcome: "done", end_block: 101, reply, from: "0xa", children: [{ entry: "sent", to: "0xa", value: "150000000000000" }] }, "The program ran it 1 block later and sent no reply of its own. The program sent 150 VARA to the sender."],
  [{ outcome: "failed", value: "2000000000000", reason: "Stopped with an error: NotEnoughValue", reply: { ...reply, value: "2000000000000" } }, "It stopped with an error: NotEnoughValue. 2 VARA went back to the sender."],
  [{ outcome: "failed", value: "500000000000000", reason: "Ran out of gas", reply }, "It ran out of gas. Its reply did not return the 500 VARA it carried."],
  [{ outcome: "queued", end_block: null }, "It is in the queue. No program has run it yet."],
  [{ outcome: "answered", value: null, reply }, "The program ran it and replied in the same block."],
  [{ outcome: "sent", entry: "sent", value: "150000000000000", steps: [{ kind: "expired", block: 129 }] }, "Nobody read it, and it expired 29 blocks later. The 150 VARA it carried went to the recipient."],
]
for (const [given, want] of cases) {
  const got = whatHappened({ entry: "handle", block: 100, end_block: 100, value: "0", waits: 0, reason: null, reply: null, steps: [], children: [], ...given } as unknown as LiveMessageDetail).replaceAll("\u00a0", " ")
  if (got !== want) throw new Error(`\n${got}\nshould read\n${want}`)
}
const deeds: [Parameters<typeof deed>, string][] = [
  [[{ entry: "handle", method: "ServiceSyncUpdate.Process", outcome: "answered" }, "Bridge light client"], "brought Ethereum's blocks to Vara"],
  [[{ entry: "handle", method: "Pair.SwapExactTokensForTokens", outcome: "failed" }, "RivrDEX WVARA/WUSDT pool"], "tried to swap tokens"],
  [[{ entry: "handle", method: "Pair.SwapExactTokensForTokens", outcome: "done" }, "0x1234…5678"], "asked a program for “swap exact tokens for tokens”"],
  [[{ entry: "handle", method: null, outcome: "done" }, "WUSDT"], "sent a message whose meaning is not published on the chain"],
]
for (const [given, want] of deeds) if (deed(...given) !== want) throw new Error(`${deed(...given)}\nshould read\n${want}`)
console.log(`${cases.length + deeds.length} sentences read right`)
