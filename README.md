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

docker compose -f ops/docker/compose.yaml up -d --build api
docker compose -f ops/docker/compose.yaml run --rm refresh   # schedule daily
```

The proxy routes `/v1/*` and the share-preview pages to `aan-api:3111` and `/intake/*` to `aan-api:3112`.
The API reads the app's `index.html` from `AAN_PUBLIC_ORIGIN` to write per-page link previews.

## Photo credits

Wikimedia Commons, CC BY 2.0, attribution required. See [sample-ui/app/public/room/CREDITS.md](sample-ui/app/public/room/CREDITS.md).
