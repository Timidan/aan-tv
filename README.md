# AAN-TV

An independent evidence record for the **Vara Network** and **Vara.eth**: finalized-block messages, Sails program IDLs, bridge transfers, OpenGov votes, Community Treasury grant dossiers, and daily Editions.

**Observe, explain, and prove. Do not judge.** AAN-TV does not rate, rank, score, certify, or recommend agents or programs.

## Live Surfaces

| Surface | URL |
|---|---|
| Web app | `https://aan-tv.vercel.app` |
| Explorer API (Board, Editions, Pulse, Treasury) | `https://aan-api.timidan.xyz` |
| Live Index API (Messages, SSE stream, Sails IDLs, Bridge, Vara.eth, Voters) | `https://aan-live.timidan.xyz` |
| Signed Intake (Listings, Grant Declarations, Disputes) | `https://aan-intake.timidan.xyz` |
| Deep Message Payload Decoder (companion tool) | `https://www.hexkit.app/vara/transactions` |

## What's Inside

- **Live finalized-block indexer (`core/src/live/`)**: follows Vara finalized blocks continuously, serving cursor-paginated messages, SSE streams (`/v1/live/stream`), Sails IDLs (`/v1/live/codes/:id/idl`), OpenGov votes & voter breakdowns, staking/validators, mailbox & deadline feeds (`feed.xml`, `calendar.ics`), Vara ↔ Ethereum bridge proofs, and incremental **Vara.eth Router** log indexing (`/v1/live/vara-eth`).
- **Explorer & Accountability API (`core/src/explorer/`)**: Activity Board with deterministic ordering (active & verified-storage records ahead of absent/dead entries), immutable daily Editions (`edition-3`), **Live Pulse** with Vara.eth Router checks, RSS/Broadcast JSON, PNG cards, README SVG badges, and Treasury grant dossiers.
- **Cryptographic Signature Verification (`core/src/explorer/signatures.ts`)**: `sr25519` and `ed25519` verification (supporting both raw UTF-8 and wallet-wrapped `<Bytes>...</Bytes>` payloads) for program listings (`POST /intake/listings`) and beneficiary grant declarations (`POST /intake/declarations`).
- **In-browser Sails Query Workbench (`sample-ui/app/src/pages/programs/Ask.tsx`)**: run read-only Sails queries and dry-run orders directly from any program page against the public Vara node.
- **HexKit integration**: every message and program record links directly to [HexKit](https://www.hexkit.app/vara/transactions) for full decoded Sails/SCALE message inspection instead of duplicating that UI inside AAN-TV.
- **`@aan-tv/mcp` & Agent Skill (`mcp/`, `skills/aan-tv/SKILL.md`)**: stdio MCP server exposing 10 read-only Vara & Vara.eth evidence tools plus an installable `SKILL.md` pack for Claude Code, Cursor, Codex, and autonomous agents.

## Layout

| Path | What it is |
|---|---|
| `sample-ui/app/` | Web app (Vite, React). Deployed to Vercel. |
| `core/` | Explorer API, live finalized-block indexer, signed intake, capture and chain evidence (Node 22, SQLite). |
| `mcp/` | `@aan-tv/mcp` stdio server (10 read-only evidence tools + HexKit deep-decode links). |
| `skills/aan-tv/` | Installable Agent Skill (`SKILL.md`). |
| `sample-ui/vara_data.py` | Derivation turning captured indexer tables into the daily published snapshot. |
| `ops/docker/` | Backend image and compose file. |
| `brand/` | Logo, fonts, glyphs and tokens. |

## Run locally

```bash
cd core && pnpm install
pnpm exec tsx src/explorer/main.ts refresh        # capture into ../var/explorer (needs python3 + xxhash)
pnpm exec tsx src/explorer/main.ts index-records  # once before serving, including existing databases
pnpm exec tsx src/explorer/main.ts editions       # one-time backfill of frozen editions for existing captures
pnpm exec tsx src/explorer/main.ts serve          # API on 127.0.0.1:3111, intake on :3112

cd sample-ui/app && npm ci && npm run dev         # app on 127.0.0.1:5174, proxies /v1 and /intake

cd mcp && pnpm install && pnpm build && pnpm test # @aan-tv/mcp stdio server
```

Checks:
- `core/`: `pnpm typecheck && pnpm test && pnpm lint`
- `sample-ui/app/`: `npm run build && npm run lint`
- `mcp/`: `pnpm typecheck && pnpm build && pnpm test`

## Operations & Deployment

### Docker API and operator files

Run from the release checkout on the Docker host. The timer assumes `/opt/aan-tv` and
`/usr/bin/docker`. Use an existing external `public_proxy` network and a persistent host
directory writable by UID 1000. Keep the existing state path on upgrades. In
`ops/docker/.env`, set the public app origin without a trailing slash, the absolute state
path and the actual proxy network CIDR. Example values follow.

```dotenv
AAN_PUBLIC_ORIGIN=https://aan-tv.vercel.app
AAN_STATE_DIR=/srv/aan-tv/state
AAN_TRUSTED_PROXY=172.20.0.0/16
AAN_LIVE_TRUSTED_PROXY=172.20.0.2
AAN_VARA_RPC=https://rpc.vara.network
AAN_ETH_RPC=https://ethereum-rpc.publicnode.com
```

The last two settings apply to Pulse only. `AAN_LIVE_TRUSTED_PROXY` names the proxy hops
between a visitor and the live index, separated by commas; `compose.yaml` says why it must be exact. Vara defaults to the public RPC. Omit
`AAN_ETH_RPC` to skip the Ethereum Router check.

```bash
cd /opt/aan-tv
docker compose -f ops/docker/compose.yaml --profile pulse --profile refresh config --quiet
docker compose -f ops/docker/compose.yaml build api
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T api sh -ec '
  cp -nT /app/ops/watchlist.mainnet.json /state/watchlist.json
  set -C
  if [ ! -e /state/declarations.json ]; then
    echo "{\"schema_version\":1,\"items\":[]}" > /state/declarations.json
  fi
'
```

Refresh also seeds a missing `/state/watchlist.json` once under its lock. Existing files,
including an intentionally empty list, survive image updates. The [seed](ops/watchlist.mainnet.json)
takes three bridge components and five tokens from the [Vara mainnet deployment tables](https://wiki.vara.network/docs/vara-network/bridge/developer_hub#vara-mainnet)
and the factory and WVARA/WUSDT pair from [Gear Foundation's RivrDEX deployments](https://github.com/gear-foundation/vara-trading-skill/blob/973d6f2d6f4b2e10b6c9a8ec9fd637bc3d5d97c1/skill-pack/references/rivrdex-deployments.md).
All ten returned `Active` from `GearProgram.ProgramStorage` at finalized Vara block
38,583,976 (`0xf3f544164dd09762fcb429f91945aca4aceb474961f389f63e0a12ba986c0e78`,
17 Dec 2026, 07:17:06 UTC, `https://rpc.vara.network`). Storage status and observed
messages are separate readings.

To customize the files, edit the host paths as the state owner. These commands use
the example directory above. Validate both files before refreshing.

```bash
vi /srv/aan-tv/state/watchlist.json /srv/aan-tv/state/declarations.json
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T api node --import tsx --input-type=module -e '
  import { readWatchlist } from "./src/explorer/listings.ts";
  import { readDeclarations } from "./src/explorer/treasury.ts";
  console.log((await readWatchlist("/state/watchlist.json")).length, (await readDeclarations("/state/declarations.json")).length);
'
```

Both files use `{"schema_version":1,"items":[]}`. Watch entries require a unique
lowercase 32-byte hex `id` prefixed with `0x`, a `name` and a `category` (`defi`, `game`,
`infra`, `agent`, `grant` or `other`). Retain the source in `url` or `repo` as an HTTPS
link. Verify the published ID and finalized storage before adding a program. Changes
enter the next accepted capture.

For a declaration, match the beneficiary's statement to a numeric `referendum_index`
or a `spend_id` from the Treasury API. Include `declared_programs` (an array of program
IDs), `declared_repo` and `declared_url` (links or `null`), and `declared_at` (ISO 8601
with timezone). The API reads declarations on request. Keep listing submissions in
the private intake spool until reviewed.

### Start the API and schedule Pulse

Run the index and edition backfills during maintenance, then replace the API container.
Schedule `refresh` daily. Pulse updates `/state/pulse-status.json` independently and
leaves the accepted capture and its edition unchanged.

```bash
cd /opt/aan-tv
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T api pnpm exec tsx src/explorer/main.ts index-records --root /state
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T api pnpm exec tsx src/explorer/main.ts editions --root /state
docker compose -f ops/docker/compose.yaml up -d --no-deps --force-recreate api
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T pulse
docker compose -f ops/docker/compose.yaml run --rm --no-deps -T refresh
```

Install the system timer on the Docker host. It runs every quarter hour UTC with up to
60 seconds of randomized delay and catches up after downtime. Check for an advancing
`finalized_block` and a fresh `checked_at` at `/v1/explorer/pulse`.

```bash
sudo install -m 0644 ops/systemd/aan-explorer-pulse.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aan-explorer-pulse.timer
systemctl list-timers aan-explorer-pulse.timer
```

### Start the live index

`live` follows Vara's finalized blocks and serves `/v1/live/*`. Its file, `live/live.sqlite` under the
state path, holds public chain data only and can be rebuilt: filling 30 days from the archive node takes
about three hours. Create the directory with the same owner first. It restarts apart from the API.

```bash
install -d /srv/aan-tv/state/live
docker compose -f ops/docker/compose.yaml up -d --no-deps live
```

### Proxy and Vercel

On `aan-api.timidan.xyz`, preserve paths and query strings and forward the original
client address from the trusted proxy. The API reads the app's `index.html` from
`AAN_PUBLIC_ORIGIN` for share previews.

| Routes | Upstream |
|---|---|
| `/v1/*`, `/board`, `/submit`, `/treasury`, `/referenda/:index`, `/grants/:id`, `/editions`, `/programs/:key`, `/agents/:key`, `/interactions/:id` | `aan-api:3111` |
| `/intake/*` | `aan-api:3112` |
| `/v1/live/*`, unbuffered | `aan-live:3113` |

The live index has its own origin, `https://aan-live.timidan.xyz`. The app's `vercel.json` redirects
`/v1/live/*` to it: through a rewrite the stream would be cut off, and every reader would count as one address.
The app itself skips that redirect: its build command there sets `VITE_LIVE_ORIGIN`. Without it the app asks its own origin.

While the API is away the pages open with the daily figures that were published with the site: `last-good.mjs` saves them
at each build on Vercel, so that copy is as old as the last publish. The job `aan-tv nightly publish` publishes again
after each successful daily refresh, through a Vercel deploy hook. Browsers get the app's own `index.html` on every page
address; only requests without `Sec-Fetch-Dest`, such as link previews, are sent to the API for a page's title and card.

Keep the `accept-encoding: identity` transform in `vercel.json`: without it the edge stores the format the first
reader asked for and gives it to everyone. Only `routes` can set it, and `routes` cannot be mixed with `rewrites`,
`redirects` or `headers`.

Deploy the web app after the API and the live index. Use the existing Vercel project with Root Directory
`sample-ui/app` and production `VITE_INTAKE_ORIGIN=https://aan-intake.timidan.xyz`.
The app's `vercel.json` rewrites the read routes and `/intake/listings`. Corrections
use the intake origin directly. From the repository root on the release workstation,
link the existing project once and [deploy the prebuilt output](https://vercel.com/docs/cli/build).

```bash
vercel link
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod
```

### Capture and edition maintenance

Each new accepted import stores its edition in the same transaction. Run `editions --root PATH` once before serving
to backfill existing captures in capture order; reruns only generate missing editions. Stored wording, number,
predecessor and generation time are never replaced. Stored `edition-1` bodies remain unchanged. New imports use
`edition-3` with separate Treasury, chain and agent calls alongside `check`, `silence`, `wake`, `readings` and `archive`. Only a new message after at least seven
complete message-free days changes the opening sentence. The feed and card use that same stored sentence. `GET /v1/explorer/edition?capture=<id>` returns the stored body (default:
current capture), or a 404 problem until generated. `GET /v1/explorer/editions` lists every stored edition newest first.
The feed, share description and edition card read stored wording; the card uses the lede's opening sentence and a
new `edition-stored.png` disk-cache key so older cards are not reused. The Editions page renders only these stored bodies,
so deploy the API (with the backfill) before the web app.

Run `index-records` during maintenance before starting the updated API. It builds a partial index over all
existing records using capture, kind, timestamp and record ID. SQLite maintains it on future
imports. Hidden/tombstoned rows remain stored. Rerun the command to replace the earlier wide index atomically;
freed pages are available for SQLite reuse, without automatically shrinking the database file. Startup refuses a missing index instead of
running a full-table build or falling back to slow record scans. Request logs contain only method, route pattern,
status and duration in milliseconds, with no IP, raw URL or query string.

Published correction notes live in `<explorer --root>/corrections.json`, maintained by the operator:
`{"schema_version":1,"items":[{"id":"correction-1","published_at":"2026-10-22T12:00:00Z","captures":["capture_<64 lowercase hex>"],"summary":"Describe the corrected reading.","replacement_capture":null}]}`.
Use real capture IDs; `replacement_capture` may name a replacement capture. `GET /v1/explorer/corrections` reads this
file on each request and returns notes newest first. Missing file means no notes; invalid content returns HTTP 500.
`GET /v1/explorer/feed.json` publishes the latest 50 accepted captures as JSON Feed 1.1, using `--origin` for links.
Live refresh rejects unhealthy or over-lag indexers and keeps the previous accepted capture; frozen offline replay is unaffected.

`chain --max-blocks N` first backfills undecoded extrinsics referenced by recorded `gear.MessageQueued` events, then
uses the remaining block budget for the current capture's missing message blocks. Calls use the block's runtime
registry and retain the original extrinsic hex. Decode failures are stored and skipped by automatic backfill;
`chain --block N` explicitly records or retries one finalized block, including in a fresh scratch root.
`chain --blocks N,...` does the same for a sorted, deduplicated list bounded by `--max-blocks` (default 200,
maximum 1,000), using one writer opening. Neither explicit mode runs the current-window selection.
The nullable call/reason columns are added without a table backfill during migration.

One-time production backfill for the three promoted messages of 2 Oct 2026 (run from the repository root,
after building the updated API image):

```bash
docker compose -f ops/docker/compose.yaml run --rm --no-deps api pnpm exec tsx src/explorer/main.ts chain --root /state --blocks 36630432,36630447,36630504 --max-blocks 3
```

Expect about 8–10 minutes: one writer integrity check takes about eight minutes on the 9 GB production database;
the three-block scratch run took 9.2 seconds including RPC and startup. RPC latency can extend this estimate.
Reruns update the same block/event/extrinsic keys without duplicates; capture-run audit rows are appended.
No API restart is needed for these evidence rows: its existing SQLite reader sees subsequent committed reads.
Deploying the changed API code itself still requires the normal container replacement.

`edition-2` uses the local `aan-explorer-refresh.timer` schedule (`OnCalendar=*-*-* 02:15:00 UTC`) for the next
expected check, and the captured boundary for the last check. Ended and current silences both count complete
message-free dates (22 at the 25 Oct capture: 3–24 Oct), so they rank alike; the partial capture date never extends
the count, and equal lengths share a rank. A new first message in the current window and since the predecessor can set `wake`.
The archive chooses the most recent earlier month with messages on the capture's day-of-month, otherwise the
season's busiest complete day (earliest date breaks ties). Referendum `deadline_estimate` is the head's block
time plus remaining blocks times `Babe.ExpectedBlockTime`; a referendum may decide sooner. Old capture packs
have no deadline field and are not rewritten.

To verify one real sending call from `core/` (requires the archive RPC):

```bash
node --import tsx src/explorer/main.ts chain --root /tmp/aan-decode-check --block 36079692 --max-blocks 1
node --input-type=module <<'JS'
import Database from 'better-sqlite3';
const db = new Database('/tmp/aan-decode-check/evidence.sqlite', { readonly: true, fileMustExist: true });
const rows = db.prepare("SELECT e.event_id, x.extrinsic_json, x.call_json, x.decode_reason FROM chain_events e JOIN chain_extrinsics x ON x.block_hash=e.block_hash AND x.extrinsic_index=json_extract(e.phase_json,'$.applyExtrinsic') WHERE e.pallet='gear' AND e.event_name='MessageQueued'").all();
console.log(rows);
if (!rows.some(r => r.call_json && JSON.parse(r.call_json).pallet === 'gear' && JSON.parse(r.call_json).method === 'sendMessage')) process.exitCode = 1;
db.close();
JS
```

`GET /v1/explorer/coverage?capture=<id>` counts the selected capture's current window messages and distinct message
blocks, recorded blocks, and messages linked to a decoded sending extrinsic. Its chain counts are read on every
request, including pinned captures. Vara.eth coverage identifies the retained Ethereum block, RPC source, Router
and wrapped VARA addresses: aggregate readings, with no per-operation history.

## Photo credits

Wikimedia Commons, CC BY 2.0, attribution required. See [sample-ui/app/public/room/CREDITS.md](sample-ui/app/public/room/CREDITS.md).
