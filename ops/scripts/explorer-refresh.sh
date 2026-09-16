#!/usr/bin/env bash
set -euo pipefail
repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
state_root="${AAN_EXPLORER_ROOT:-$repo_root/var/explorer}"
mkdir -p "$state_root"
# One refresh at a time; a failed capture never moves the current SQL pointer.
exec 9>"$state_root/refresh.lock"
flock -n 9 || exit 0
cd "$repo_root/core"
pnpm exec tsx src/explorer/main.ts refresh --root "$state_root"
# Then the finalized chain evidence for the blocks of this window's messages, a bounded batch per day.
exec pnpm exec tsx src/explorer/main.ts chain --root "$state_root" --max-blocks "${AAN_CHAIN_MAX_BLOCKS:-200}"
