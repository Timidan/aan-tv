#!/usr/bin/env bash
set -euo pipefail

for required_command in git node corepack pnpm; do
  if ! command -v "${required_command}" >/dev/null 2>&1; then
    printf 'Missing required command: %s\n' "${required_command}" >&2
    exit 1
  fi
done

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
core_dir="${repo_dir}/core"

required_node_version=v22.23.1
actual_node_version="$(node --version)"
if [[ "${actual_node_version}" != "${required_node_version}" ]]; then
  printf 'Expected Node %s, found %s\n' "${required_node_version}" "${actual_node_version}" >&2
  exit 1
fi

required_pnpm_version=11.23.0
invocation_dir="$(pwd)"
cd "${core_dir}"
actual_pnpm_version="$(pnpm --version)"
cd "${invocation_dir}"
if [[ "${actual_pnpm_version}" != "${required_pnpm_version}" ]]; then
  printf 'Expected pnpm %s, found %s\n' "${required_pnpm_version}" "${actual_pnpm_version}" >&2
  exit 1
fi

if [[ ! -f "${core_dir}/pnpm-lock.yaml" ]]; then
  printf 'Missing core/pnpm-lock.yaml\n' >&2
  exit 1
fi

if [[ -n "$(git -C "${repo_dir}" ls-files 'var/**')" ]]; then
  printf 'Runtime state under var/ must not be tracked\n' >&2
  exit 1
fi

printf 'AAN-TV backend preflight passed\n'
