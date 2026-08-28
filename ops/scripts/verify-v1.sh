#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"

"${script_dir}/preflight.sh" --phase ops

cd "${repo_dir}/core"
pnpm lint
pnpm typecheck
pnpm check:schemas
pnpm check:contracts
pnpm test
pnpm build

cd "${repo_dir}/web"
pnpm check:runtime
pnpm check:contracts
pnpm check:format
pnpm lint
pnpm typecheck
pnpm check:product-language
pnpm test
pnpm build

for script in "${script_dir}"/*.sh; do
  bash -n "${script}"
done

printf 'AAN-TV V1 verification passed\n'
