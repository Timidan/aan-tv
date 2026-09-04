#!/usr/bin/env bash
set -euo pipefail

phase=foundation
if [[ "${1:-}" == "--phase" ]]; then
  phase="${2:-}"
  shift 2
fi
if [[ "$#" -ne 0 ]] || [[ "${phase}" != "foundation" && "${phase}" != "ops" ]]; then
  printf 'Usage: %s [--phase foundation|ops]\n' "$0" >&2
  exit 2
fi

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

# A local build can resolve an ignored or untracked source file that a release
# clone will never contain. Keep the deployable runtime closed over Git so the
# ordinary verifier and the staged-clone build see the same inputs.
runtime_scope=(
  core/src
  core/schemas
  core/migrations
  web/app
  web/components
  web/lib
  web/public
  ops
)
untracked_runtime="$(git -C "${repo_dir}" ls-files --others --exclude-standard -- "${runtime_scope[@]}")"
ignored_runtime="$(
  git -C "${repo_dir}" ls-files --others --ignored --exclude-standard -- "${runtime_scope[@]}"
)"
if [[ -n "${untracked_runtime}" || -n "${ignored_runtime}" ]]; then
  printf 'Runtime inputs must be tracked before verification:\n%s\n%s\n' \
    "${untracked_runtime}" "${ignored_runtime}" >&2
  exit 1
fi

if [[ "${phase}" == "ops" ]]; then
  for required_command in curl flock sha256sum sqlite3 systemd-analyze; do
    if ! command -v "${required_command}" >/dev/null 2>&1; then
      printf 'Missing operations command: %s\n' "${required_command}" >&2
      exit 1
    fi
  done

  for required_path in /usr/bin/bash /usr/bin/flock; do
    if [[ ! -x "${required_path}" ]]; then
      printf 'Systemd unit dependency is missing at its pinned path: %s\n' "${required_path}" >&2
      exit 1
    fi
  done

  if [[ ! -f "${repo_dir}/web/pnpm-lock.yaml" ]]; then
    printf 'Missing web/pnpm-lock.yaml\n' >&2
    exit 1
  fi
fi

printf 'AAN-TV %s preflight passed\n' "${phase}"
