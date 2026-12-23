// Every part of the look in every state, on one page (development only, at /look).
import { useState } from "react"
import { Shell } from "@/Shell"
import { A, Bars, Button, Choice, Copy, Facts, Field, Fold, NotRead, PageHead, Paper, Section, Skeleton, Table, Tabs, TabsContent, TabsList, TabsTrigger, Tag, Ticket, Unavailable, Word, Zero, type Bin } from "."

const A1 = "0xdcc9a7830fb6da75774e8ac3dc498b5dcc8634da0be306357e3b758f33bb9f53", A2 = "0xc52ba8e0288bb897ac4c9c8de03fb9848f9f65b1a78360fc7c1515ca621120b2", A3 = "0x0ece28b9eda28fdc7f90a51eace08ec4f051710f4772b6b2c4823cff9c09c14f"
const short = (id: string) => `${id.slice(0, 6)}...${id.slice(-4)}`
const BINS: Bin[] = Array.from({ length: 30 }, (_, i) => ({ label: `${i + 1} Dec`, value: i === 11 || i === 12 ? null : i % 7 === 3 ? 0 : Math.round(260 + 60 * Math.sin(i * 1.7) + (i === 20 ? 400 : 0)), part: i === 20 ? 38 : i % 9 === 0 ? 4 : 0 }))
const ROWS = [{ id: A1, kind: "wallet" as const, sent: 7412, got: 0, last: "4 minutes ago" }, { id: A2, kind: "program" as const, sent: 12, got: 7460, last: "4 minutes ago" }, { id: A3, kind: "wallet" as const, sent: 31, got: 2, last: "3 hours ago" }]

export default function Sheet() {
  const [days, setDays] = useState<"1" | "7" | "30">("7")
  return (
    <Shell>
      <PageHead title="The parts" sub="Every part of the look, in each of its states. Paint is the page, paper lies on it, keys go down under a finger." aside={<Choice label="Stretch" value={days} onChange={setDays} options={[["1", "Day"], ["7", "7 days"], ["30", "30 days"]]} />} />
      <Section title="Keys and links" aside={<Copy text={A1} label="Copy address" />}>
        <div className="flex flex-wrap items-center gap-6">
          <Button kind="lead">Open the dashboard</Button><Button>Load 50 more</Button><Button size="small">Small key</Button><Button disabled>Nothing more</Button><Button kind="quiet">Clear the question</Button>
          <A to="/board">A link in text</A><A to="https://vara.network">One that leaves</A>
          <span tabIndex={0} data-tip="Read from the chain, block 38,728,885">Where this comes from</span>
        </div>
      </Section>
      <Section title="Tickets and tags">
        <ol className="lk-tickets">
          {ROWS.map((r) => <li key={r.id}><Ticket to={`/address/${r.id}`} cols="minmax(0, 1.6fr) minmax(0, 1fr) auto 150px"><b>{r.kind === "program" ? "Bridge light client" : short(r.id)}</b><span>{r.sent} sent, {r.got} received</span><Word tone={r.kind === "program" ? undefined : r.sent > 100 ? undefined : "failed"}>{r.kind === "program" ? "Ran, no reply" : r.sent > 100 ? "Answered" : "Failed"}</Word><span className="num md:text-right">{r.last}</span></Ticket></li>)}
        </ol>
        <p className="mt-6 flex flex-wrap items-center gap-6"><Tag>Waiting until block 38 730 100</Tag><Tag>Vote closes at block 38 801 000</Tag></p>
      </Section>
      <Section title="A table on paper">
        <Table label="Addresses" rows={ROWS} rowKey={(r) => r.id} cols={[
          { head: "Address", cell: (r) => <A to={`/address/${r.id}`}>{short(r.id)}</A> },
          { head: "Kind", cell: (r) => r.kind }, { head: "Sent", num: true, cell: (r) => r.sent }, { head: "Received", num: true, cell: (r) => r.got }, { head: "Last message", num: true, cell: (r) => r.last },
        ]} />
      </Section>
      <Section title="Facts, a fold and a field">
        <div className="grid gap-10 lg:grid-cols-2">
          <Paper><Facts rows={[["Method", "ServiceReplayBack.Start"], ["When", "25 Nov, 16:40, block 37 983 725"], ["Value", "0 VARA"], ["From", <A key="from" to={`/address/${A1}`}>{A1}</A>]]} /><Fold summary="Show the first 4 096 bytes"><code className="lk-code">0x886bb3bba5c82c0883ad9f77862c72f4171d1d834480212894a7bf55e1ffd3ba</code></Fold></Paper>
          <div className="grid content-start gap-6"><Field label="Program address" hint="0x and 64 characters" placeholder="0x" /><Field label="Contact" error="This is not an address we can write to" defaultValue="someone at example" /></div>
        </div>
      </Section>
      <Section title="None, not read, unavailable">
        <div className="grid gap-8 lg:grid-cols-3"><Zero>messages in 30 days</Zero><NotRead what="Votes before block 31 000 000" why="The index starts at that block." /><Unavailable what="Treasury balance" why="The node did not answer at 14:02." /></div>
      </Section>
      <Section title="Charts">
        <Tabs defaultValue="bars">
          <TabsList><TabsTrigger value="bars">Columns</TabsTrigger></TabsList>
          <TabsContent value="bars"><Paper><Bars bins={BINS} label="Messages a day" unit=" messages" /></Paper></TabsContent>
        </Tabs>
      </Section>
      <Section title="About to arrive"><div className="grid gap-1"><Skeleton h={70} /><Skeleton h={70} /><Skeleton h={70} w="70%" /></div></Section>
    </Shell>
  )
}
