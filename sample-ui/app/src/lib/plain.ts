/** Plain meanings of the words Vara uses, shown where such a word is pressed (components/Term.tsx). Each must stay true to the chain. */
export const MEANS = {
  address: "The name a wallet or a program goes by on Vara. It starts with 0x and has 64 letters and digits, so it is shown shortened.",
  approval: "Of the votes for and against, the part in favour. A vote counts for more if its VARA is locked for longer.",
  backer: "Someone who puts VARA behind validators and gets a part of what they earn.",
  block: "One page of Vara's record. A new one is added about every 3 seconds.",
  bridge: "The way tokens move between Vara and Ethereum.",
  era: "Half a day. For each one Vara chooses its validators anew and works out their rewards.",
  final: "It can't change any more: more than two thirds of the validators have confirmed the block.",
  gas: "The work a sender allows a program to do for a message. If the program needs more, the message fails.",
  interface: "The list of things a program can be asked to do, published by its authors.",
  locked: "VARA its owner can't send yet. The chain lets a little of it go with every block.",
  message: "A request from one address to another. It can carry instructions and VARA.",
  program: "Software that lives on Vara. It has its own address, keeps its own data and answers messages.",
  referendum: "A vote that anyone holding VARA can take part in. If it passes, the chain carries it out by itself.",
  relay: "A script that copies news from one chain to another, here from Ethereum to Vara.",
  reply: "What a program sends back when it has finished with a message.",
  rules: "The rules of the chain, as code that every validator runs. A vote can replace them.",
  season: "A public list of agents on Vara and of the programs made for them. AAN-TV has counted it since 12 May 2026.",
  stake: "VARA locked behind a validator. It earns rewards while the validator works, and takes time to unlock.",
  support: "How much of all VARA voted yes or abstained, each VARA counted once.",
  treasury: "VARA that belongs to the network. A vote decides what is paid from it.",
  unread: "Messages that programs sent to a wallet. They stay until it answers or claims them, or until their time runs out.",
  validator: "A computer that runs Vara: it adds new blocks and checks the blocks of the others.",
  VARA: "The network's own token. It pays for messages, stands behind validators and counts in votes.",
  voucher: "Fees that someone paid in advance, so that another wallet can send messages without paying.",
  WVARA: "VARA on Ethereum: a token that stands for the VARA somebody sent over the bridge.",
  wallet: "An address that is not a program. A person or a script usually holds its key.",
} as const
export type Word = keyof typeof MEANS

/** An era is half a day. Rounded down, so that a time is never overstated: 63 eras is "31 days". */
export const eras = (n: number) => (n === 1 ? "half a day" : n < 4 ? "a day" : `${Math.floor(n / 2)} days`)

/** What was recorded, without treating an unfinished message or a passing vote as work done. */
const reply = "The program ran the message and sent a reply.", noReply = "The program finished without sending a reply of its own."
const skipped = "The program could not run this message.", paused = "The program paused work on this message.", queue = "The message is in line to run, with no later result recorded."
const ready = "Anyone can finish this with one transaction on Ethereum.", deposit = "Someone must pay the deposit before the vote can be decided."
const preparing = "People can vote now, but the time for deciding has not started.", deciding = "The vote is in the period when it can pass."
const confirming = "The vote must keep enough approval and support until the confirmation period ends."
const idle = "The pool has no validators earning rewards for it right now."
const unpaid = "The treasury has agreed to the payment but has not made it yet.", expired = "Nobody collected the approved payment before the deadline."
const stopped = "The vote was cancelled before it finished.", dropped = "Time ran out before the vote reached a decision."
export const STATES: Record<string, string> = {
  Answered: reply, "Done, with a reply": reply, "Ran, no reply": noReply, "Done, no reply": noReply,
  Done: "The program finished running this message.", Failed: "The program stopped with an error.",
  "Did not run": skipped, "Not run": skipped, Waiting: paused, "Not finished": paused, Queued: queue, "In the queue": queue,
  Sent: "A program sent this message out, with no result of its own to report.",
  Arrived: "The bridge on Ethereum carried out the transfer or order.", "Ready to finish": ready, "Ready to deliver": ready,
  "Waiting for proof": "Ethereum needs proof of the Vara block this left in or a later one.",
  "Cannot arrive yet": "The bridge could not show that the last step would work on Ethereum.",
  "Not delivered": "The bridge has no record of this arriving on Ethereum.",
  "Waiting for a deposit": deposit, "Waits for its deposit": deposit, Preparing: preparing, "Not decided yet": preparing,
  "Waits for a free place": "The vote can be decided once another vote of its kind ends.",
  Voting: "People who hold VARA can vote on this proposal.", Deciding: deciding, "Being decided": deciding,
  Confirming: confirming, "Has enough votes, must keep them": confirming,
  Passed: "The vote approved the proposal.", "Did not pass": "The vote ended without approving the proposal.",
  Dropped: dropped, "Timed out": dropped, Stopped: stopped, Cancelled: stopped,
  "Not known yet": "The vote ended but its result is missing from the record.",
  "Vote open": "People can still vote on whether the treasury should pay.",
  "Approved, not paid": unpaid, "Not paid yet": unpaid, Paid: "The treasury sent the payment to the recipient.",
  "Not collected": expired, Expired: expired, "Not passed": "The vote on this payment did not pass.",
  "Not recorded": "The record does not say what happened.",
  "Not paid out": "The validator and its backers have a reward to collect.",
  "No points": "The validator was chosen but earned no points for its work.",
  "Earns nothing": idle, "Earns nothing now": idle,
  Unread: "The message is still in the wallet’s inbox.", Active: "The voucher can still be used to pay fees.", "Expired, still funded": "The voucher can no longer pay fees and its owner can take back what remains.",
  Running: "The chain lists this program as active.", Ended: "The chain records this program as terminated.",
  "Closed itself": "The program chose to stop running.", "No program here": "No program was found at this address when it was checked.",
  "State not known": "The record does not say whether this program can run.",
  "Could not be read": "The attempt to read this information failed.",
  Approved: "The proposal was accepted.", Rejected: "The proposal was turned down.",
  "Approved for listing": "A reviewer accepted the program for the public list.", "Revision requested": "A reviewer asked the author to make changes.",
}
