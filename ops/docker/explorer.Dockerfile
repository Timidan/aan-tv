# Explorer API, intake, daily refresh and Pulse share the /state volume.
FROM node:22.23.4-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates python3 python3-xxhash make g++ util-linux \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@11.23.0
WORKDIR /app/core
COPY core/package.json core/pnpm-lock.yaml core/pnpm-workspace.yaml ./
# better-sqlite3 compiles from source, hence make and g++ above.
RUN pnpm install --frozen-lockfile
COPY core/ ./
COPY sample-ui/vara_data.py /app/sample-ui/vara_data.py
COPY ops/scripts/explorer-refresh.sh ops/scripts/explorer-pulse.sh /app/ops/scripts/
COPY ops/watchlist.mainnet.json /app/ops/
USER node
ENV AAN_EXPLORER_ROOT=/state
