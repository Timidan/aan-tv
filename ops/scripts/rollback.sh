#!/usr/bin/env bash
set -euo pipefail

release=
root=
apply=0
system_rollback=0
usage() {
  printf 'Usage: %s --release <prior-release> --root <staging-root> [--dry-run|--apply] [--system]\n' "$0" >&2
}
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --release) release="${2:-}"; shift 2 ;;
    --root) root="${2:-}"; shift 2 ;;
    --dry-run) apply=0; shift ;;
    --apply) apply=1; shift ;;
    --system) system_rollback=1; shift ;;
    *) usage; exit 2 ;;
  esac
done
if [[ -z "${release}" || -z "${root}" || ! "${release}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  usage
  exit 2
fi
for command_name in awk cut find git realpath sha256sum sort xargs; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    printf 'Missing rollback command: %s\n' "${command_name}" >&2
    exit 1
  }
done
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
node_runner="${script_dir}/node.sh"
"${node_runner}" --version >/dev/null
root="$(realpath -m -- "${root}")"
if [[ "${root}" == "/" && "${system_rollback}" -ne 1 ]]; then
  printf 'A system-root rollback requires the explicit --system flag\n' >&2
  exit 2
fi
if [[ "${root}" != "/" && "${system_rollback}" -eq 1 ]]; then
  printf -- '--system is valid only with --root /\n' >&2
  exit 2
fi
install_root="${root%/}/opt/aan-tv"
target="${install_root}/releases/${release}"
current_path="${install_root}/current"
if [[ ! -f "${target}/release-manifest.json" ]]; then
  printf 'Rollback release is not a verified staged release: %s\n' "${target}" >&2
  exit 1
fi

readarray -t manifest_values < <("${node_runner}" -e '
  const fs = require("node:fs");
  const [path, expectedRelease] = process.argv.slice(1);
  const value = JSON.parse(fs.readFileSync(path, "utf8"));
  const valid = value?.schema_version === 1
    && value.release_id === expectedRelease
    && typeof value.source_commit === "string"
    && /^[a-f0-9]{40}$/.test(value.source_commit)
    && typeof value.source_tree === "string"
    && /^[a-f0-9]{40}$/.test(value.source_tree)
    && typeof value.builds?.core_sha256 === "string"
    && /^[a-f0-9]{64}$/.test(value.builds.core_sha256)
    && typeof value.builds?.web_sha256 === "string"
    && /^[a-f0-9]{64}$/.test(value.builds.web_sha256)
    && value.publication_pointer_changed === false;
  if (!valid) process.exit(2);
  process.stdout.write([
    value.source_commit,
    value.source_tree,
    value.builds.core_sha256,
    value.builds.web_sha256,
  ].join("\n"));
' "${target}/release-manifest.json" "${release}")
if [[ "${#manifest_values[@]}" -ne 4 ]]; then
  printf 'Rollback release manifest is invalid: %s\n' "${target}" >&2
  exit 1
fi
source_commit="${manifest_values[0]}"
source_tree="${manifest_values[1]}"
expected_core_sha256="${manifest_values[2]}"
expected_web_sha256="${manifest_values[3]}"
release_status="$(git -C "${target}" status --porcelain --untracked-files=all \
  | awk '$0 != "?? release-manifest.json"')"
if [[ "$(git -C "${target}" rev-parse HEAD)" != "${source_commit}" ]] \
  || [[ "$(git -C "${target}" rev-parse 'HEAD^{tree}')" != "${source_tree}" ]] \
  || [[ -n "${release_status}" ]]; then
  printf 'Rollback release source does not match its committed manifest: %s\n' "${target}" >&2
  exit 1
fi
if [[ ! -d "${target}/core/dist" || ! -d "${target}/web/.next" ]]; then
  printf 'Rollback release is missing a built core or web artifact: %s\n' "${target}" >&2
  exit 1
fi
tree_hash() {
  local tree_root="$1"
  (
    cd "${tree_root}"
    find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum | cut -d ' ' -f 1
  )
}
if [[ "$(tree_hash "${target}/core/dist")" != "${expected_core_sha256}" ]] \
  || [[ "$(tree_hash "${target}/web/.next")" != "${expected_web_sha256}" ]]; then
  printf 'Rollback release build hashes do not match its manifest: %s\n' "${target}" >&2
  exit 1
fi
if [[ -e "${current_path}" && ! -L "${current_path}" ]]; then
  printf 'Current release path is not a symlink: %s\n' "${current_path}" >&2
  exit 1
fi
publication_pointer="${root%/}/var/lib/aan-tv/publications/current.json"
pointer_before=absent
if [[ -f "${publication_pointer}" ]]; then
  pointer_before="$(sha256sum "${publication_pointer}" | cut -d ' ' -f 1)"
fi
current_release=none
if [[ -L "${current_path}" ]]; then current_release="$(readlink -- "${current_path}")"; fi
printf 'Rollback plan: code %s -> releases/%s; immutable data and current.json are untouched\n' \
  "${current_release}" "${release}"
if [[ "${apply}" -ne 1 ]]; then
  printf 'Dry run complete\n'
  exit 0
fi
temporary_link="${install_root}/.rollback-${release}-$$"
ln -s -- "releases/${release}" "${temporary_link}"
mv -Tf -- "${temporary_link}" "${current_path}"
pointer_after=absent
if [[ -f "${publication_pointer}" ]]; then
  pointer_after="$(sha256sum "${publication_pointer}" | cut -d ' ' -f 1)"
fi
if [[ "${pointer_before}" != "${pointer_after}" ]]; then
  printf 'Publication pointer changed during code rollback\n' >&2
  exit 1
fi
printf 'AAN-TV code rollback applied; services were not restarted and current.json is unchanged\n'
