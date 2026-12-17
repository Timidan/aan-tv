#!/usr/bin/env bash
set -euo pipefail
repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
state_root="${AAN_EXPLORER_ROOT:-$repo_root/var/explorer}"
mkdir -p "$state_root"
state_root="$(cd -- "$state_root" && pwd)"
exec 9>"$state_root/pulse.lock"
flock -n 9 || exit 0
args=(pulse --root "$state_root")
if [[ -n "${AAN_VARA_RPC:-}" ]]; then args+=(--rpc "$AAN_VARA_RPC"); fi
if [[ -n "${AAN_ETH_RPC:-}" ]]; then args+=(--eth-rpc "$AAN_ETH_RPC"); fi
cd "$repo_root/core"
exec pnpm exec tsx src/explorer/main.ts "${args[@]}"
