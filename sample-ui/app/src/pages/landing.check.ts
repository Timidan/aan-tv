// node src/pages/landing.check.ts
import { dayLine, didLine, followLine, waitLine } from "./landing.words.ts"

const same = (got: string, want: string) => { if (got !== want) throw new Error(`\n${got}\nshould read\n${want}`) }
same(dayLine({ total: 1302, senders: 13, recipients: 1, read: "all" }, false), "1,302 messages in the last day, from 13 senders to 1 recipient.")
same(dayLine({ total: 1, senders: 1, recipients: 1, read: "some" }, false), "1 message in the last day, with parts of it not read yet, from 1 sender to 1 recipient.")
same(dayLine({ total: 0, senders: 0, recipients: 0, read: "all" }, false), "Nobody sent a message in the last day.")
same(dayLine({ total: 0, senders: 0, recipients: 0, read: "none" }, false), "The last day has not been read yet.")
same(dayLine(null, true), "The last day can't be read right now, so no count is shown.")
same(waitLine({ count: 1, next: null, unread: 0 }, false), "1 thing is waiting")
same(waitLine({ count: 0, next: null, unread: 2 }, false), "What is waiting has not all been read")
same(waitLine(null, true), "What is waiting can't be read right now")
same(didLine({ did: "swapped tokens", count: 6 }, 10), "Most messages of the day swapped tokens")
same(didLine({ did: null, count: 10 }, 10), "Every message of the day asked for something whose meaning is not published")
same(didLine({ did: "swapped tokens", count: 5 }, 10), "What was done in the last day")
same(didLine(null, 0), "Nothing was done in the last day")
same(followLine(53, 4), "53 programs were used in the last 30 days. 4 votes are open")
same(followLine(1, null), "1 program was used in the last 30 days")
same(followLine(0, 0), "No program was used in the last 30 days. No vote is open")
console.log("the landing's sentences read right")
