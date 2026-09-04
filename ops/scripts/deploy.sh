#!/usr/bin/env bash
set -euo pipefail

release=
root=
activate=0
system_deploy=0

usage() {
  printf 'Usage: %s --release <id> --root <staging-root> [--no-promote|--activate] [--system]\n' "$0" >&2
}
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --release) release="${2:-}"; shift 2 ;;
    --root) root="${2:-}"; shift 2 ;;
    --no-promote) activate=0; shift ;;
    --activate) activate=1; shift ;;
    --system) system_deploy=1; shift ;;
    *) usage; exit 2 ;;
  esac
done
if [[ -z "${release}" || -z "${root}" || ! "${release}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  usage
  exit 2
fi
for command_name in cp find git pnpm realpath sha256sum; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    printf 'Missing deploy command: %s\n' "${command_name}" >&2
    exit 1
  }
done

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
node_runner="${script_dir}/node.sh"
"${node_runner}" --version >/dev/null
runtime_node="$("${node_runner}" -p 'process.execPath')"
export PATH="$(dirname -- "${runtime_node}"):${PATH}"
root="$(realpath -m -- "${root}")"
if [[ "${root}" == "/" && "${system_deploy}" -ne 1 ]]; then
  printf 'A system-root deploy requires the explicit --system flag\n' >&2
  exit 2
fi
if [[ "${root}" != "/" && "${system_deploy}" -eq 1 ]]; then
  printf -- '--system is valid only with --root /\n' >&2
  exit 2
fi
if [[ -n "$(git -C "${repo_dir}" status --porcelain --untracked-files=all)" ]]; then
  printf 'Deployment requires a clean committed checkout\n' >&2
  exit 1
fi

release_parent="${root%/}/opt/aan-tv/releases"
install_root="${root%/}/opt/aan-tv"
mkdir -p -- "${release_parent}"
destination="${release_parent}/${release}"
if [[ -e "${destination}" ]]; then
  printf 'Release already exists: %s\n' "${destination}" >&2
  exit 1
fi
staging="${release_parent}/.release-${release}-$$"
cleanup() {
  if [[ -n "${staging:-}" && -d "${staging}" ]]; then
    rm -rf -- "${staging}"
  fi
}
trap cleanup EXIT

source_commit="$(git -C "${repo_dir}" rev-parse HEAD)"
source_tree="$(git -C "${repo_dir}" rev-parse 'HEAD^{tree}')"
git clone --quiet --local --no-hardlinks "${repo_dir}" "${staging}"
git -C "${staging}" checkout --quiet --detach "${source_commit}"

if [[ ! -d "${repo_dir}/core/node_modules" || ! -d "${repo_dir}/web/node_modules" ]]; then
  printf 'Verified installed dependencies are required for an offline staged build\n' >&2
  exit 1
fi
cp -a -- "${repo_dir}/core/node_modules" "${staging}/core/node_modules"
cp -a -- "${repo_dir}/web/node_modules" "${staging}/web/node_modules"

(
  cd "${staging}/core"
  pnpm install --frozen-lockfile --offline
  pnpm build
)
(
  cd "${staging}/web"
  pnpm install --frozen-lockfile --offline
  pnpm check:runtime
  pnpm check:contracts
  pnpm build
)

tree_hash() {
  local tree_root="$1"
  (
    cd "${tree_root}"
    find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum | cut -d ' ' -f 1
  )
}
core_build_sha256="$(tree_hash "${staging}/core/dist")"
web_build_sha256="$(tree_hash "${staging}/web/.next")"
node_version="$("${node_runner}" --version)"
core_pnpm_version="$(cd "${staging}/core" && pnpm --version)"
web_pnpm_version="$(cd "${staging}/web" && pnpm --version)"
if [[ "${core_pnpm_version}" != "${web_pnpm_version}" ]]; then
  printf 'Core and web builds resolved different pnpm versions: %s != %s\n' \
    "${core_pnpm_version}" "${web_pnpm_version}" >&2
  exit 1
fi
pnpm_version="${core_pnpm_version}"
created_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
"${node_runner}" -e '
  const fs = require("node:fs");
  const [path, release, commit, tree, createdAt, nodeVersion, pnpmVersion, coreHash, webHash] = process.argv.slice(1);
  fs.writeFileSync(path, JSON.stringify({
    schema_version: 1,
    release_id: release,
    source_commit: commit,
    source_tree: tree,
    created_at: createdAt,
    runtime: { node: nodeVersion, pnpm: pnpmVersion },
    builds: { core_sha256: coreHash, web_sha256: webHash },
    publication_pointer_changed: false,
  }, null, 2) + "\n");
' "${staging}/release-manifest.json" "${release}" "${source_commit}" "${source_tree}" \
  "${created_at}" "${node_version}" "${pnpm_version}" "${core_build_sha256}" "${web_build_sha256}"

mv -- "${staging}" "${destination}"
staging=
printf 'AAN-TV release staged: %s\n' "${destination}"

if [[ "${activate}" -eq 1 ]]; then
  current_path="${install_root}/current"
  if [[ -e "${current_path}" && ! -L "${current_path}" ]]; then
    printf 'Current release path exists and is not a symlink: %s\n' "${current_path}" >&2
    exit 1
  fi
  temporary_link="${install_root}/.current-${release}-$$"
  ln -s -- "releases/${release}" "${temporary_link}"
  mv -Tf -- "${temporary_link}" "${current_path}"
  printf 'AAN-TV code release activated: %s; services were not restarted and current.json was not changed\n' "${release}"
else
  printf 'Release remains inactive; current code and current Publication are unchanged\n'
fi
