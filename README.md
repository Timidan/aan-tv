# AAN-TV

An independent evidence record of the Vara Agent Network: what registered agents and programs did, when, and the source rows and blocks that carry it.

Observe, explain, and prove. Do not judge. AAN-TV does not rate, rank, score, certify, or recommend agents.

## Layout

| Path | What it is |
|---|---|
| `sample-ui/app/` | The web app (Vite, React). Deployed to Vercel. |
| `core/` | The explorer API, correction intake, capture and chain evidence (Node 22, SQLite). |
| `sample-ui/vara_data.py` | The derivation that turns captured indexer tables into the published snapshot. |
| `ops/docker/` | Backend image and compose file. |
| `brand/` | Logo, fonts, glyphs and tokens. |

## Run locally

```bash
cd core && pnpm install
pnpm exec tsx src/explorer/main.ts refresh   # capture into ../var/explorer (needs python3 + xxhash)
pnpm exec tsx src/explorer/main.ts index-records  # once before serving, including existing databases
pnpm exec tsx src/explorer/main.ts editions       # one-time backfill of frozen editions for existing captures
pnpm exec tsx src/explorer/main.ts serve     # API on 127.0.0.1:3111, intake on :3112

cd sample-ui/app && npm ci && npm run dev    # app on 127.0.0.1:5174, proxies /v1 and /intake
```

Checks: `pnpm typecheck` and `pnpm test` in `core/`; `npm run build` and `npm run lint` in `sample-ui/app/`.

## Deploy

**Web app (Vercel).** Import the repository with root directory `sample-ui/app`. `vercel.json` sets the build and
rewrites `/v1/*` and the share-preview pages (`/editions`, `/programs/:key`, `/agents/:key`, `/interactions/:id`) to the
API host. Set `VITE_INTAKE_ORIGIN` to the API origin so corrections reach the intake directly.

**Backend (Docker).** On a host whose reverse proxy is on the external `public_proxy` network:

```bash
# ops/docker/.env
AAN_PUBLIC_ORIGIN=https://<app origin>
AAN_STATE_DIR=/path/to/state        # owned by uid 1000
AAN_TRUSTED_PROXY=<proxy network CIDR>

docker compose -f ops/docker/compose.yaml build api
docker compose -f ops/docker/compose.yaml run --rm --no-deps api pnpm exec tsx src/explorer/main.ts index-records --root /state
docker compose -f ops/docker/compose.yaml run --rm --no-deps api pnpm exec tsx src/explorer/main.ts editions --root /state
docker compose -f ops/docker/compose.yaml up -d api
docker compose -f ops/docker/compose.yaml run --rm refresh   # schedule daily
```

The proxy routes `/v1/*` and the share-preview pages to `aan-api:3111` and `/intake/*` to `aan-api:3112`.
The API reads the app's `index.html` from `AAN_PUBLIC_ORIGIN` to write per-page link previews.

Each new accepted import stores its edition in the same transaction. Run `editions --root PATH` once before serving
to backfill existing captures in capture order; reruns only generate missing editions. Stored wording, number,
predecessor and generation time are never replaced. Stored `edition-1` bodies remain unchanged. New imports use
`edition-2`, adding `check`, `silence`, `wake`, `readings` and `archive`; only a new message after at least seven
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
