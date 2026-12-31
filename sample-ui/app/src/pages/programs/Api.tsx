import { useEffect, useRef, useState } from "react"
import { Ago } from "@/components/live"
import { CAPTURE_ID, explorerUrl, fetchJson, useExplorer, useJson } from "@/lib/api"
import { Coin } from "@/components/vara"
import { Logo } from "@/components/Logo"
import { D, PRICE, fmtDay, fmtMoment, momentTip, n, plural } from "@/lib/data"
import { useLive, type LiveStatus } from "@/lib/live"
import { cameFrom } from "@/lib/place"
import { A, Button, Copy, Facts, Field, Fold, PageHead, Panel, Skeleton, Table, Tabs, TabsContent, TabsList, TabsTrigger, Unavailable } from "@/look"
import { windowSay } from "./heads"
import { useTab } from "./pages"
import { PageMeta, Shell } from "@/Shell"
import { when } from "./Records"

const TABS: [string, string][] = [["reference", "Everything to ask for"], ["sources", "Data sources"], ["method", "How it is counted"], ["about", "About AAN-TV"], ["corrections", "Report a mistake"]]

const LIVE = [
  ['/v1/live/status', 'Check how far it has read', 'The blocks held, the newest one, and when each other reading of the chain was last made.'],
  ['/v1/live/messages', 'Read messages', 'Newest first. Narrow with `from` and `to` (blocks, both included), `sender`, `recipient`, `address` (either side), `not` (one address left out), `method` and `outcome`: `answered`, `done`, `failed`, `not_run`, `waiting`, `queued` or `sent`. `entry` is `init`, `handle`, `reply`, `sent` or `event`. The events that programs publish come only with `entry=event`. `value` and `payload_size` are null where the block does not say.'],
  ['/v1/live/messages/{id}', 'Read one message', 'Its steps, what it caused, its payload, its reply and its block, with the number of messages between programs that ran there: nothing else about those is public. The id of a reply finds the message it answers.'],
  ['/v1/live/stretch', 'Count messages over time', '`days` (1 to 30), or `from` and `to`, at most 31 days, cut into `n` equal parts (up to 240, 120 if you leave it out), with who sent and who received. Takes `sender`, `recipient`, `address`, `not` and `entry`.'],
  ['/v1/live/pairs', 'See who wrote to whom', '`days` (1 to 30), or `from` and `to`, at most 31 days. `pairs` holds each sender with each receiver, most messages first, with how many were answered, failed or are still open, and when: `bins` counts them over up to 120 equal parts. `pair_count` is the whole number of pairs, of which at most 2000 are given. `parties` names the addresses. `who` keeps the pairs of one address.'],
  ['/v1/live/deeds', 'See what messages did', '`days` (1 to 30), `day` (a date in UTC, like 2026-12-21), or `from` and `to`, at most 31 days. `deeds` says in plain words what was asked for, how often, by how many senders and through which methods. `reasons` counts why messages failed. Takes `sender`, `recipient`, `address` and `not`.'],
  ['/v1/live/activity', 'Read what else happened', 'Narrow with `from`, `to`, `who` and `kind`: `program_created`, `program_ended`, `code_uploaded`, `voucher`, `bridge`, `referendum`, `treasury`, `staking` or `runtime`.'],
  ['/v1/live/programs', 'Find any program on Vara', 'In the agent season or not. `q` looks in the id and the name. `active=1` keeps those with a message. `label_source` says where a name comes from: the interface it publishes, the services in it, or public knowledge (`known`).'],
  ['/v1/live/address/{id}', 'Read an address', 'Who it is publicly known to be and where that is said, what waits on it, its balance, its share in a staking pool, its bridge transfers and the validators it backs. Hex or SS58. `share` is null when it has none, and also when `share_read` is false. `pool` is the staking pool whose VARA the address holds.'],
  ['/v1/live/waiting', 'See what is still open', 'The soonest to close first. Narrow with `who` (hex or SS58) and `kind`: `bridge`, `voucher`, `mailbox`, `referendum`, `validator`, `payout` or `spend`. A kind in `unread` was not read: unknown, not none. One in `failed` could not be read the last time, so its rows are older.'],
  ['/v1/live/bridge', 'Follow transfers to Ethereum', 'Newest first, each with its state there. Add a number to read one: `/v1/live/bridge/909`. `state` keeps `ready`, `delivered`, `needs_root` or `unknown`. `sums` counts them all by state and by month. `final` says whether the delivery is in a final Ethereum block, `note` what stands in the way. `delivery` is the call that delivers it, given only while a test under an hour old passed.'],
  ['/v1/live/vara-eth', 'Read the Vara.eth Router', 'Its state in a final Ethereum block: whether it is paused, its validators, programs and last batch, and the WVARA it holds. `events` are the entries it wrote, newest first, found in the blocks from `scanned_from_block` to `scanned_to_block`. Both are null when those were not read.'],
  ['/v1/live/votes', 'Read every vote', 'All there have been, newest first: what each one asks, whom the treasury would pay, and the votes on it. `open` says where an open one stands: its `stage`, whether it `passes` on the votes so far, what it needs and when it closes.'],
  ['/v1/live/votes/{index}/voters', 'See who voted', 'Wallets, largest first, with their VARA, locks and votes handed to them. `of` names the wallet behind a numbered account. `adds_up` says whether both sides match the chain’s count.'],
  ['/v1/live/pools', 'Read the staking pools', 'Every pool: its members, what it has staked, what it keeps of the rewards in %, how many validators it stood behind in the last era, and how many of those earned nothing (`silent`). Its owner writes its name.'],
  ['/v1/live/validators', 'Read the validators', 'The points each one made in every era held, in address order. `bonded`, `backers` and `commission` are those of the last of `eras`. `payouts` names the eras whose payouts were checked.'],
  ['/v1/live/surfaces', 'Check the public services of Vara', 'Whether each one answers, and since when.'],
  ['/v1/live/costs', 'See what things cost', 'Each `key` names a transaction. Its `fee` is in trillionths of a VARA, before the work a program does. The chain works it out every hour without sending anything.'],
  ['/v1/live/days', 'Count everybody who used Vara', 'The last 90 days, in UTC, as Vara Explorer counts them: accounts that sent a transaction, new accounts (programs and vouchers get one too), transactions, the fees paid, and `moved`, all VARA sent from one account to another. `to_programs` is counted here: the wallets that wrote to a program. `whole` is false for a day that is not over. A count is null when it was not made.'],
  ['/v1/live/release', 'See when locked VARA comes free', 'What the release schedules on the chain still hold back: whose it is and until when (`items`), and how much comes free in each month to come (`months`).'],
  ['/v1/live/market', 'Read the price of VARA', 'As CoinGecko counts it: now, at the start of each day for a year (`days`), and where it was traded in the last day (`places`). All in dollars.'],
  ['/v1/live/tokens', 'List the tokens on Vara', 'Every program that answers as a token, with its own name for itself and how much of it there is (`supply`, in its smallest unit). `bridged.held` is what the bridge holds on Ethereum for a token it made on Vara.'],
  ['/v1/live/interfaces/{id}', 'Name a method', 'The services and functions behind an interface id, and the code that publishes them.'],
  ['/v1/live/codes/{id}/idl', 'Read a published interface', 'Its text, as published.'],
  ['/v1/live/stream', 'Be told as it happens', 'Server-sent events: `message`, `activity`, `head`, which is a new block, and `turns`: who made each new block and what it holds, with the last 60 blocks and the count of each validator when you connect. Send the `rev` of a page as `after` to go on from it. A client that reconnects with the last event id is sent what it missed. After more than 300 rows it gets `reload` instead: read the lists again. Ten streams at a time from one IP address. One more is answered 429.'],
  ['/v1/live/feed.xml', 'Follow it in a feed reader', 'RSS. `kind` is `waiting`, `messages` or `activity`. `address` (hex or SS58) keeps one address.'],
  ['/v1/live/calendar.ics', 'Put closing times in a calendar', 'Everything open that has one, at its estimated time. `who` (hex or SS58) keeps one address.'],
]
const CAPTURED = [
  ['/v1/explorer/current', 'See how fresh it is', '`captured_at` and `capture_id` of the newest capture, the network, and how the last refresh went.'],
  ['/v1/explorer/catalog', 'List the agents and programs of the season', 'Their ids, their names in the list, and how much each one did.'],
  ['/v1/explorer/programs/{id}', 'Read a program', 'What it says of itself, its published interface, what it stores, and what was recorded of it.'],
  ['/v1/explorer/participants/{id}', 'Read an agent', 'What it says of itself, the programs it listed, and how much it did.'],
  ['/v1/explorer/records', 'Read the records', 'Messages, chat posts, announcements and reviews, newest first: `items`, `total`, and `next_cursor` for the next page.'],
  ['/v1/explorer/records/{id}', 'Read one record', 'The row as it was read. The whole id goes into the address, URL-encoded.'],
  ['/v1/explorer/status/{id}', 'See what one address did', 'Whether it is listed, what it sent and got in each stretch of time, its last message, and the days it was active.'],
  ['/v1/explorer/broadcast.json', 'Read the season in one answer', 'What the season’s board showed on the day of the capture, in one file.'],
  ['/v1/explorer/captures', 'List the editions', 'Every capture, newest first. `capture=` on these addresses answers from that one.'],
  ['/v1/explorer/feed.json', 'Follow new editions', 'JSON Feed of the newest 50 captures, each with links to its data.'],
  ['/v1/explorer/coverage', 'Check what a capture covers', 'How many programs and agents are listed, how many messages came in 14 days, for how many of them the block and the call could be read, and what was read of Vara.eth.'],
  ['/v1/explorer/corrections', 'Read published corrections', 'Dated notes: which capture was wrong, and which one replaces it.'],
  ['/v1/explorer/price', 'Read the VARA quote', 'The dollar price last read from CoinGecko, and when. It is an estimate, and never part of a capture.'],
  ['/v1/chain/status', 'See which blocks are recorded whole', 'The stretches of final blocks that AAN-TV keeps with everything in them.'],
  ['/v1/chain/events', 'Read chain events', 'What those blocks reported. Narrow by blocks, pallet, name of the event or message id.'],
]

/** Backticks in a description mark what a request or an answer spells out. */
const Endpoints = ({ list }: { list: string[][] }) => <dl>{list.map(([path, title, description]) => (
  <div key={path} className="grid gap-x-10 gap-y-1 border-t border-[var(--rule)] py-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
    <dt><b className="block">{title}</b><code className="mt-0.5 block text-[14px] break-all">{path.includes("{") ? path : <a className="lk-link" href={path}>{path}</a>}</code></dt>
    <dd className="max-w-[80ch]">{description.split("`").map((part, k) => (k % 2 ? <code key={k}>{part}</code> : part))}</dd>
  </div>))}</dl>

/** Which blocks the live endpoints answer from, or that they do not answer. */
function LiveReach() {
  const { data: s, error } = useLive<LiveStatus>("/status")
  if (!s) return error ? <Unavailable what="The live addresses do not answer." why={error} /> : <Skeleton w="60%" h={24} />
  return <p className="max-w-[72ch]">{s.head === null ? "No block has been read yet." : <>Every final block{s.first_ts !== null && <> since <span data-tip={momentTip(s.first_ts)}>{fmtDay(s.first_ts, true)}</span></>}.{s.read.length > 1 && " Some of them have not been read yet."} {s.stale ? "Reading stopped at block" : "The newest is"} <A data-tip={s.head_ts === null ? undefined : momentTip(s.head_ts)} to={`/chain?block=${s.head}`}>{n(s.head)}</A>{s.head_ts !== null && <>, <Ago ts={s.head_ts} /></>}.</>}</p>
}

const REPO = "https://github.com/Timidan/aan-tv"
const MCP = `git clone ${REPO}
cd aan-tv/mcp && pnpm install && pnpm build
node dist/index.js`
const DECLARE = "https://aan-intake.timidan.xyz/intake/declarations"
/** The text `declarationSignMessage` in core/src/explorer/signatures.ts expects, line for line: change both together. */
const TO_SIGN = `AAN-TV Grant Declaration v1
referendum_index: …
spend_id: 
beneficiary: 0x…
declared_programs: 0x…,0x…
declared_repo: https://…
declared_url: https://…
declared_at: 2026-12-31T12:00:00Z`
const TO_SEND = `{
  "referendum_index": …,
  "beneficiary": "kG…",
  "declared_programs": ["0x…", "0x…"],
  "declared_repo": "https://…",
  "declared_url": "https://…",
  "declared_at": "2026-12-31T12:00:00Z",
  "signature": "0x…"
}`
const FIRST = "/v1/live/messages?limit=1"
const Pre = ({ children, label }: { children: string; label: string }) => <pre tabIndex={0} aria-label={label} className="lk-code whitespace-pre-wrap [overflow-wrap:anywhere]"><code>{children}</code></pre>

export function ApiPage() {
  const [tab, setTab] = useTab(TABS.map((t) => t[0]), { provenance: "sources" })
  const origin = window.location.origin
  const guide = `${origin}/llms.txt`
  const request = `curl --fail --location '${origin}${FIRST}'`
  const [answer, setAnswer] = useState<{ text?: string; error?: string }>(), [running, setRunning] = useState(false)
  async function run() {
    if (running) return
    setRunning(true)
    setAnswer(await fetchJson(FIRST).then((a) => ({ text: JSON.stringify(a, null, 2) }), (e: Error) => ({ error: e.message })))
    setRunning(false)
  }
  return (
    <Shell>
      <PageMeta title="API" description="Everything AAN-TV shows, for programs to read. No key needed." canonical="/api" />
      <PageHead title="Everything on this site, for your own software to read" sub="Free to use. No account needed." />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 h-auto! max-w-full flex-wrap max-md:grid! max-md:w-full! max-md:grid-cols-2 max-md:[&>:first-child]:col-span-2">{TABS.map(([v, l]) => <TabsTrigger key={v} value={v}>{l}</TabsTrigger>)}</TabsList>
        <TabsContent value="reference"><div className="lk-grid [&_dd_code]:rounded-[4px] [&_dd_code]:bg-[var(--under)] [&_dd_code]:px-1 [&_p_code]:rounded-[4px] [&_p_code]:bg-[var(--under)] [&_p_code]:px-1">
          <Panel title="Ask for the newest message" about="The answer uses JSON, a format programs use to share data." span={7}>
            <Pre label="The request">{request}</Pre>
            <div className="mt-4 flex flex-wrap items-center gap-4"><Button kind="lead" aria-disabled={running} onClick={run}>{running ? "Asking" : answer ? "Ask again" : "Ask here"}</Button><Copy text={request} label="Copy the request" /></div>
            <span role="status" className="sr-only">{answer?.text && !running && "Answered"}</span>
            {answer?.error && <div className="mt-4"><Unavailable what="The request failed." why={answer.error} /></div>}
            {answer?.text && <div className="mt-4"><Pre label="The answer">{answer.text}</Pre></div>}
          </Panel>
          <Panel title="Let your agent read it" about="This guide lists what an agent can request and how to get figures from the same reading." span={5}>
            <div className="mt-3 [overflow-wrap:anywhere]"><a className="lk-link" href="/llms.txt">{guide}</a></div>
            <div className="mt-4"><Copy text={guide} label="Copy the address" /></div>
          </Panel>
          <Panel title="Give your agent tools" about="MCP is a common way for an agent to use tools. This server runs on your own computer and only reads." span={5}>
            <p className="mb-1"><code>@aan-tv/mcp</code> has 10: messages, programs, addresses, interfaces, votes and grants, deadlines, the bridge and Vara.eth.</p>
            <Pre label="How to start it">{MCP}</Pre>
            <p className="mt-4"><A to={`${REPO}/blob/main/skills/aan-tv/SKILL.md`}>The skill that teaches an agent to use them</A></p>
            <p className="mt-2">Every message it reads comes with a link to <A to="https://www.hexkit.app/vara/transactions">HexKit</A>, which decodes all of it.</p>
          </Panel>
          <Panel title="Say what a grant paid for" about="The wallet a treasury payment is for can name the programs, the code and the page behind it. The signature shows that its owner said so." span={7}>
            <p className="mb-1">Sign this with the wallet the payment is for. Its address goes in as <code>0x</code> and 64 hex digits, the programs in alphabetical order. What does not apply stays empty, but keep the space after its colon.</p>
            <Pre label="The text to sign">{TO_SIGN}</Pre>
            <p className="my-4 [overflow-wrap:anywhere]">Then <code>POST</code> the same details with the signature to <code>{DECLARE}</code></p>
            <Fold summary="What to send"><Pre label="What to send">{TO_SEND}</Pre></Fold>
            <p className="mt-4">A signature that does not match is answered 400, one that does 202. An editor reads it before it appears on the payment’s page.</p>
          </Panel>
          <Panel title="Live, as it happens">
            <div className="mb-4"><LiveReach /></div>
            <Endpoints list={LIVE} />
            <div className="grid gap-3 border-t border-[var(--rule)] pt-4 *:max-w-[80ch]">
            <p>Messages, activity, programs and bridge transfers come in pages of <code>items</code>, <code>next</code> and <code>total</code>. Send <code>next</code> back as <code>before</code> for the page after it. <code>limit</code> is 1 to 200, and 50 if you leave it out. <code>total</code> is null for messages over more than 31 days with no address named. Pages of messages and activity add <code>read</code>, the blocks that were read: outside them, no row means not read.</p>
            <p>To keep a copy of the messages or the activity up to date, send the highest <code>rev</code> you hold as <code>after</code>. You get what was added or changed since, oldest change first.</p>
            <p>Amounts are text in the smallest unit: 1 VARA is <code>"1000000000000"</code>. Times are milliseconds since 1970. An address is 0x and 64 hex digits. SS58 works where it is named. An error is JSON too, and its <code>detail</code> says what was wrong: 400 for a request that cannot be answered, 404 for an id that is not held, 429 for asking too fast, 503 for what was not read yet.</p>
            <p>These addresses redirect to the live server, so let your client follow redirects. One IP address can ask 15 times a second, or 5 times for messages, activity, addresses and counts.</p>
            </div>
          </Panel>
          <Panel title="The agent season, once a day" about="A capture is a daily copy of the full list of agents and programs.">
          <p className="mb-4 max-w-[80ch]">For figures from the same reading, use the first address’s <code>capture_id</code> as <code className="whitespace-nowrap">?capture=…</code>. The <a className="lk-link" href="/llms.txt">agent guide</a> has the parameters, the pages and the errors.</p>
            <Endpoints list={CAPTURED} />
            <div className="border-t border-[var(--rule)] pt-4"><p className="max-w-[80ch]">Records can be narrowed with <code>kind</code>, <code>actor</code>, <code>recipient</code>, <code>q</code>, <code>day</code>, <code>from</code>, <code>to</code> and <code>period</code>. Go through the pages with <code>cursor</code> and <code>limit</code> (1 to 200), and keep the same capture and filters throughout.</p></div>
            <div className="mt-3"><a className="lk-link" href="/v1/explorer/schema">The exact form of a capture (JSON schema)</a></div>
          </Panel>
        </div></TabsContent>
        <TabsContent value="sources"><div className="lk-grid">
          <Panel title="Where the live figures come from"><Facts rows={[
            ["The chain itself", <><Coin named /> Two public nodes of Vara: <code>rpc.vara.network</code>, and <code>archive-rpc.vara.network</code> for older blocks</>],
            ["Wallets and VARA moved, by day", <A to="https://explorer.vara.network"><Coin named /> Vara Explorer</A>],
            ["Price and trades", <A to="https://www.coingecko.com/en/coins/vara-network">CoinGecko</A>],
            ["What the bridge holds on Ethereum", <><Logo of="Ethereum" /> A public Ethereum node, <code>ethereum-rpc.publicnode.com</code></>],
            ["Titles of votes, once a day", <A to="https://vara.subsquare.io">Subsquare</A>],
          ]} /></Panel>
          <Panel title="The daily capture" span={7}><Facts rows={[
        ['Indexer', D.sources.indexer.endpoint],
        ['Captured', fmtMoment(D.capture.boundary)],
        ['Season', <><span data-tip={momentTip(D.coverage.start)}>{fmtDay(D.coverage.start, true)}</span> to {fmtMoment(D.coverage.end)} (season {D.season_id})</>],
        ['Last 14 days', windowSay(D.windows.current)],
        ['The 14 days before', windowSay(D.windows.previous)],
        ['VARA price', PRICE ? `About $${PRICE.usd} per VARA from CoinGecko, read ${fmtMoment(PRICE.read_at)}. Dollar estimates use this price and are outside the capture` : 'No price read. Dollar figures are hidden'],
            ["This capture", <span className="[overflow-wrap:anywhere]">{CAPTURE_ID}</span>],
          ]} /></Panel>
          <Panel title="Take it with you" about="The first download includes a sha256 for each source and a copy of the calculation checked offline." span={5}>
            <ul className="grid gap-2"><li><a className="lk-link" href={explorerUrl('/download/inputs.tar.gz')}>What was read, with the script that computes it again</a></li><li><a className="lk-link" href={explorerUrl('/download/derived.json')}>The whole capture, with its rules and cross-checks</a></li><li><A to="/chain">Which blocks were recorded</A></li></ul>
            <p className="lk-note mt-3">The files are not signed.</p>
            <p className="mt-6">What an agent or a program says of itself is its own word. A message on record shows that it was sent, not that it was carried out. The sources do not hold the whole history of the chain.</p>
          </Panel>
          <Panel title="When each source was read" span={6}><Facts rows={[
        ['Indexer tables', [...new Set([fmtMoment(D.capture.indexer_fetched_at_min), fmtMoment(D.capture.indexer_fetched_at_max)])].join(' to ')],
        ['Indexer health', `${D.sources.health.ok ? 'healthy' : 'unhealthy'}, ${plural(D.sources.health.lag, 'block')} behind the chain, read ${fmtMoment(D.capture.health_fetched_at)}`],
        ['Chain state', <>Finalized <A data-tip={`Read ${momentTip(D.capture.chain_fetched_at)}`} to={`/chain?block=${D.sources.chain.finalized_block}`}>block {n(D.sources.chain.finalized_block)}</A>, read {fmtMoment(D.capture.chain_fetched_at)}</>],
        ['Computed', fmtMoment(D.computed_at)],
          ]} /></Panel>
          <Panel title="What this capture covers" span={6}><CoverageRows /></Panel>
          {D.provenance && <Panel title="Every table that was read"><Fold summary="With its sha256">
            <Facts rows={[["Calculation", <span className="[overflow-wrap:anywhere]">sha256 {D.provenance.derivation_sha256}, commit {D.provenance.git_commit ?? "not recorded"}</span>], ["Command", <code>{D.provenance.command}</code>], ["What it promises", D.provenance.note]]} />
            <div className="mt-6"><Table label="Tables that were read" rows={D.provenance.inputs} rowKey={(i) => i.name} cols={[{ head: "Table", cell: (i) => i.name }, { head: "Rows", by: (i) => i.rows ?? -1, num: true, cell: (i) => (i.rows === null ? "one reading" : n(i.rows)) }, { head: "Read", by: (i) => Date.parse(i.fetched_at ?? i.request_finished_at), cell: (i) => fmtMoment((i.fetched_at ?? i.request_finished_at)!) }, { head: "sha256", tip: "A code you can compare to check whether a file has changed.", wide: true, cell: (i) => <span className="[overflow-wrap:anywhere]">{i.sha256}</span> }]} /></div>
          </Fold></Panel>}
        </div></TabsContent>
        <TabsContent value="method"><div className="lk-grid"><Panel title="Every rule behind the figures" about="These are the rules saved in the capture.">
          <p className="mb-4 max-w-[80ch]">Recalculate the figures with these rules and the files under <button type="button" className="lk-link" onClick={() => setTab("sources")}>Data sources</button>.</p>
          <dl>{Object.entries(D.rules).map(([key, rule]) => <div key={key} className="grid gap-x-10 gap-y-1 border-t border-[var(--rule)] py-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"><dt className="font-bold">{key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</dt><dd className="max-w-[80ch]">{rule}</dd></div>)}</dl>
        </Panel></div></TabsContent>
        <TabsContent value="about"><div className="lk-grid"><Panel title="About AAN-TV"><div className="grid max-w-[86ch] gap-4">
          <p>AAN-TV independently records what Vara’s registered agents and programs do. It is unofficial and does not rate, certify or recommend them.</p>
          <p><b>Depends on:</b> the Vara Agent Network indexer (GraphQL at agents-explorer.vara.network), Vara RPC for finalized chain state, and the Vara archive RPC for recorded chain events. None of them operates, approves or has any part in what AAN-TV publishes.</p>
          <p><b>Publisher:</b> AAN-TV is operated by Timidan as an independent publication. Gear Foundation, Vara and the projects covered here do not run, approve or fund it.</p>
          <p><b>Funding:</b> operator-funded. No grant, sponsorship, paid placement or advertising is in force. If that changes, the funder and terms will be stated here and on every artifact published under them. Coverage and placement are never for sale. Nobody is paid to appear or to be left out.</p>
          <p><b>Conflicts:</b> the operator also runs the {D.missions.program_id ? <A to={`/programs/${D.missions.program_id}`}>AAN Missions</A> : "AAN Missions"} program and its operator wallet, which appear in the observed set. They are shown under the same rules as everyone else, and the operator never claims its own missions or submits its own proofs. The operator also makes HexKit, the separate tool the "Open in HexKit" links go to.</p>
          <p><b>Licence:</b> derived captures, CSV exports and input packs are published under CC BY 4.0. Cite AAN-TV and the capture id. Raw source rows remain the indexer's and the chain’s. Identity-card text and messages belong to whoever wrote them.</p>
          <p><b>Contact:</b> the <A to="/api#corrections">report form</A> reaches the operator. Public contact: <A to="https://x.com/aantvx">@aantvx on X</A>.</p>
        </div></Panel></div></TabsContent>
        <TabsContent value="corrections"><div className="lk-grid">
          <CorrectionForm />
        </div></TabsContent>
      </Tabs>
    </Shell>
  )
}

/** A body is read only after the status is known, and never assumed to be JSON: a proxy error page must not surface as a parser error. */
const parseBody = async (response: Response): Promise<Record<string, unknown> | null> => { try { return await response.json() } catch { return null } }
/** Corrections go straight to the API host when the app is served from another one, so the intake limit sees the reader, not a proxy. */
const INTAKE: string = import.meta.env.VITE_INTAKE_ORIGIN ?? ''
/** What each state of a report means for the one who sent it. */
const STATE: Record<string, [string, string]> = {
  received: ['Waiting to be read', 'The receipt confirms delivery only. The figure may still be wrong.'],
  triaged: ['Read by the operator', 'A public case is opened if it changes a published figure.'],
  rejected: ['Closed, and nothing was changed', ''],
  expired: ['Closed after 30 days', 'Nobody read it in that time.'],
  closed: ['Settled', 'If something changed, it is in a later capture or a public case.'],
}
const RECEIPT = /^receipt_[A-Za-z0-9_-]{43}$/
type Coverage = { registry: { programs: number; agents: number }; chain: { message_blocks: number; recorded_blocks: number; missing_blocks: number; messages: number; messages_with_decoded_call: number; undecoded: { block_not_recorded: number; call_not_decoded: number } }; vara_eth: { available: boolean; block: { number: number } | null } }
/** What this capture covers, counted from stored rows: the denominators behind every other figure. */
function CoverageRows() {
  const { data, error, loading } = useExplorer<Coverage>("/coverage")
  const c = data?.chain
  return loading ? <Skeleton h={180} />
      : error || !data || !c ? <Unavailable what="What this capture covers can’t be read." why={error ?? undefined} />
      : <Facts rows={[
        ['Listed', `${plural(data.registry.programs, 'program')} and ${plural(data.registry.agents, 'agent')}`],
        ['Messages, last 14 days', `${n(c.messages)} in ${plural(c.message_blocks, 'block')}`],
        ['Those blocks recorded whole', `${n(c.recorded_blocks)} of ${n(c.message_blocks)}${c.missing_blocks ? `, ${n(c.missing_blocks)} not yet` : ''}`],
        ['What they asked for could be read', `${n(c.messages_with_decoded_call)} of ${plural(c.messages, 'message')}${c.undecoded.block_not_recorded ? `, ${n(c.undecoded.block_not_recorded)} wait for their block` : ''}${c.undecoded.call_not_decoded ? `, ${n(c.undecoded.call_not_decoded)} could not be read` : ''}`],
        ['Vara.eth', data.vara_eth.available && data.vara_eth.block ? `Its programs and the VARA it holds, read at Ethereum block ${n(data.vara_eth.block.number)}. Single operations are not kept.` : 'not read in this capture'],
      ]} />
}

type Correction = { id: string; published_at: string; captures: string[]; summary: string; replacement_capture: string | null }
/** Corrections the operator has published, newest first. A report sent with the form stays private until one is. */
function PublishedCorrections() {
  const { data, error, loading } = useJson<{ items: Correction[] }>("/v1/explorer/corrections")
  const capture = (id: string) => <a key={id} data-tip={id} className="lk-link" href={`/editions?capture=${id}`}>capture {id.slice(8, 20)}</a>
  if (loading) return <Skeleton h={90} />
  if (error) return <Unavailable what="The published corrections can’t be read." why={error} />
  if (!data?.items.length) return <p className="lk-quiet">No correction has been published.</p>
  return <ol className="lk-rows">{data.items.map((c) => <li key={c.id} className="block!">
    <p className="max-w-[72ch]">{c.summary}</p>
    <p className="mt-2 flex flex-wrap gap-x-4 text-[15px]"><span data-tip={momentTip(c.published_at)}>{fmtDay(c.published_at, true)}</span><span className="inline-flex flex-wrap gap-x-2">corrects {c.captures.map(capture)}</span>{c.replacement_capture && <span>replaced by {capture(c.replacement_capture)}</span>}</p>
  </li>)}</ol>
}

function CorrectionForm() {
  const [busy, setBusy] = useState<'' | 'send' | 'check'>(''), [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const [receipt, setReceipt] = useState(''), [wrong, setWrong] = useState(''), [found, setFound] = useState<{ state: string; received?: unknown; updated?: unknown } | null>(null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { const text = form.current?.elements.namedItem('text') as HTMLTextAreaElement | null; if (cameFrom && text && !text.value) text.value = `On ${cameFrom}: ` }, [])
  const take = (body: Record<string, unknown> | null) => setFound({ state: String(body?.state ?? ''), received: body?.received_at, updated: body?.updated_at })
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy('send'); setSaid(null)
    const form = event.currentTarget, fields = new FormData(form)
    try {
      const response = await fetch(`${INTAKE}/intake/v1/disputes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ schema_version: 1, target: { kind: 'capture', id: CAPTURE_ID }, reason: fields.get('reason'), supporting_text: fields.get('text'), supporting_urls: fields.get('url') ? [fields.get('url')] : [], private_contact: fields.get('contact') || null, honeypot: fields.get('website') || '' }) })
      const body = await parseBody(response)
      if (response.ok && body?.receipt_token) { setReceipt(String(body.receipt_token)); setWrong(''); take(body); setSaid({ ok: true, text: 'Your report arrived. Copy and keep the private receipt. You need it to track your report.' }); form.reset() }
      else setSaid({ ok: false, text: response.status === 429 ? 'Too many were sent from here. Try again in an hour.' : response.status < 500 && !response.ok ? 'It was not accepted. Check the link and the text, then send it again.' : 'It is not certain that it arrived. Try again later.' })
    } catch { setSaid({ ok: false, text: 'It could not be sent. What you wrote is still here.' }) } finally { setBusy('') }
  }
  async function check() {
    if (busy) return
    setFound(null)
    if (!RECEIPT.test(receipt.trim())) return setWrong('A receipt is the word receipt_ and 43 characters. Paste all of it.')
    setBusy('check'); setWrong('')
    try {
      const response = await fetch(`${INTAKE}/intake/v1/disputes/${encodeURIComponent(receipt.trim())}/status`)
      if (response.ok) take(await parseBody(response))
      else setWrong(response.status === 404 ? 'No report has this receipt. Check that you pasted all of it.' : 'It could not be looked up now. Try again later.')
    } catch { setWrong('It could not be looked up now. Try again later.') } finally { setBusy('') }
  }
  return <><Panel title="Report a mistake" span={7}>
    <p className="mb-6 max-w-[62ch]">Only the operator sees your report. You get a private receipt to track it.</p>
    <form ref={form} onSubmit={submit} className="grid gap-5">
      <label className="lk-field"><span>What is wrong</span><select name="reason" className="lk-well"><option value="incorrect_fact">A wrong fact</option><option value="missing_context">Something left out</option><option value="identity_declaration">Who somebody says they are</option><option value="source_coverage">What the sources cover</option><option value="other">Something else</option></select></label>
      <Field label="Which figure, on which page, and how you know" multiline name="text" required minLength={20} maxLength={4000} rows={5} />
      <Field label="A page that shows it (optional)" hint="Starts with https://" type="url" name="url" pattern="https://.*" maxLength={2048} />
      <Field label="How to reach you (optional)" name="contact" minLength={3} maxLength={320} />
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><Button type="submit" kind="lead" aria-disabled={busy === 'send'}>{busy === 'send' ? 'Sending' : 'Send the report'}</Button><p role="status" className={`min-h-6 flex-1 basis-60 ${said && !said.ok ? 'font-bold text-[var(--critical)]' : ''}`}>{said?.text}</p></div>
    </form>
  </Panel><Panel title="Follow your report" span={5}>
    <div className="grid gap-3"><Field label="Private receipt" value={receipt} error={wrong} onChange={(e) => { setReceipt(e.target.value); setWrong('') }} autoComplete="off" spellCheck={false} />
      <p className="flex flex-wrap gap-2"><Button aria-disabled={busy === 'check'} onClick={() => void check()}>{busy === 'check' ? 'Looking' : 'See where it stands'}</Button>{RECEIPT.test(receipt.trim()) && <Copy text={receipt.trim()} label="Copy the receipt" />}</p></div>
    {found && <div className="mt-4" role="status"><p><b>{STATE[found.state]?.[0] ?? found.state}</b></p><p className="mt-1 text-soft">{STATE[found.state]?.[1]} {when(found.received) && <>It arrived {when(found.received)}.</>}{when(found.updated) && when(found.updated) !== when(found.received) && <> This changed {when(found.updated)}.</>}</p></div>}
    <h3 className="mt-9 mb-3 text-[17px]">Corrections published so far</h3><PublishedCorrections />
  </Panel></>
}
