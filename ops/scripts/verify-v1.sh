#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"

"${script_dir}/preflight.sh"

cd "${repo_dir}/core"
pnpm lint
pnpm typecheck
pnpm check:schemas
pnpm check:contracts
pnpm test
pnpm build

printf 'AAN-TV backend verification passed\n'
