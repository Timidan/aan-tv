#!/usr/bin/env bash
set -euo pipefail

umask 077

source_path=
target_path=
public_key=
usage() {
  printf 'Usage: %s --source <verified-backup> --target <new-or-empty-directory> --public-key <PEM-or-trust-directory>\n' "$0" >&2
}
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --source) source_path="${2:-}"; shift 2 ;;
    --target) target_path="${2:-}"; shift 2 ;;
    --public-key) public_key="${2:-}"; shift 2 ;;
    *) usage; exit 2 ;;
  esac
done
if [[ -z "${source_path}" || -z "${target_path}" || -z "${public_key}" ]]; then
  usage
  exit 2
fi
for command_name in find realpath sha256sum sqlite3; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    printf 'Missing restore command: %s\n' "${command_name}" >&2
    exit 1
  }
done

source_path="$(realpath -e -- "${source_path}")"
target_path="$(realpath -m -- "${target_path}")"
public_key="$(realpath -e -- "${public_key}")"
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
repo_dir="$(realpath -e -- "${repo_dir}")"
node_runner="${script_dir}/node.sh"
"${node_runner}" --version >/dev/null
runtime_node="$("${node_runner}" -p 'process.execPath')"
export PATH="$(dirname -- "${runtime_node}"):${PATH}"
if [[ "${target_path}" == "/" || "${target_path}" == "${repo_dir}" || "${target_path}" == "${source_path}" ]]; then
  printf 'Restore target is too broad or overlaps its source: %s\n' "${target_path}" >&2
  exit 2
fi
case "${public_key}" in
  "${source_path}"|"${source_path}"/*)
    printf 'Restore trust must be supplied from outside the backup source\n' >&2
    exit 2
    ;;
esac
case "${target_path}" in
  "${source_path}"/*) printf 'Restore target cannot be inside its backup source\n' >&2; exit 2 ;;
esac
if [[ -e "${target_path}" ]] && [[ -n "$(find "${target_path}" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
  printf 'Restore target must be empty: %s\n' "${target_path}" >&2
  exit 2
fi
for required_file in manifest.sha256 backup.json db/aan-tv.sqlite publications/current.json; do
  if [[ ! -f "${source_path}/${required_file}" ]]; then
    printf 'Backup is missing required file: %s\n' "${required_file}" >&2
    exit 1
  fi
done
if [[ ! -d "${source_path}/trust" ]] \
  || [[ -z "$(find "${source_path}/trust" -mindepth 1 -maxdepth 1 -type f -name '*.pem' -print -quit)" ]]; then
  printf 'Backup trust directory contains no PEM files\n' >&2
  exit 1
fi

while IFS= read -r manifest_line; do
  if [[ ! "${manifest_line}" =~ ^[a-f0-9]{64}[[:space:]][[:space:]]\./[^[:cntrl:]]+$ ]]; then
    printf 'Backup manifest contains a malformed entry\n' >&2
    exit 1
  fi
  relative_path="${manifest_line:66}"
  if [[ "${relative_path}" == /* || "${relative_path}" == *'/../'* || "${relative_path}" == '../'* ]]; then
    printf 'Backup manifest contains an unsafe path\n' >&2
    exit 1
  fi
done <"${source_path}/manifest.sha256"
(
  cd "${source_path}"
  sha256sum --check --quiet manifest.sha256
)

# A key snapshot inside the backup is evidence about the backed-up
# configuration, never its own trust anchor. Every snapshot key must already be
# present in the separately supplied trust path before restored bytes are used.
"${node_runner}" --input-type=module -e '
  import { loadTrustedPublicKeys, trustedPublicKeyIdentities } from "./core/dist/publications/index.js";
  const [snapshotPath, externalPath] = process.argv.slice(1);
  const snapshot = trustedPublicKeyIdentities(await loadTrustedPublicKeys(snapshotPath));
  const external = trustedPublicKeyIdentities(await loadTrustedPublicKeys(externalPath));
  if ([...snapshot].some((identity) => !external.has(identity))) process.exit(2);
' "${source_path}/trust" "${public_key}"

target_parent="$(dirname -- "${target_path}")"
mkdir -p -- "${target_parent}"
target_parent="$(realpath -e -- "${target_parent}")"
target_path="${target_parent}/$(basename -- "${target_path}")"
staging="${target_parent}/.restore-staging-$(basename -- "${target_path}")-$$"
if [[ -e "${staging}" ]]; then
  printf 'Restore staging path already exists: %s\n' "${staging}" >&2
  exit 1
fi
cleanup() {
  if [[ -n "${staging:-}" && -d "${staging}" ]]; then
    rm -rf -- "${staging}"
  fi
  if [[ -n "${recompute_root:-}" && -d "${recompute_root}" ]]; then
    rm -rf -- "${recompute_root}"
  fi
  if [[ -n "${method_checkout:-}" && -d "${method_checkout}" ]]; then
    git -C "${repo_dir}" worktree remove --force "${method_checkout}" >/dev/null 2>&1 || true
  fi
  if [[ -n "${method_parent:-}" && -d "${method_parent}" ]]; then
    rm -rf -- "${method_parent}"
  fi
}
trap cleanup EXIT
mkdir -- "${staging}"
for relative_path in db raw publications operations intake trust backup.json manifest.sha256; do
  cp -a -- "${source_path}/${relative_path}" "${staging}/${relative_path}"
done

integrity="$(sqlite3 "${staging}/db/aan-tv.sqlite" 'PRAGMA integrity_check;')"
if [[ "${integrity}" != "ok" ]]; then
  printf 'Restored SQLite integrity_check failed\n' >&2
  exit 1
fi

core_cli="${repo_dir}/core/dist/cli/main.js"
if [[ ! -f "${core_cli}" ]]; then
  printf 'Built core CLI is missing: %s\n' "${core_cli}" >&2
  exit 1
fi
current_id="$("${node_runner}" -e '
  const fs = require("node:fs");
  const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const id = value?.index?.current_publication_id;
  if (typeof id !== "string" || !/^pub_[a-f0-9]{64}$/.test(id)) process.exit(2);
  process.stdout.write(id);
' "${staging}/publications/current.json")"

"${node_runner}" --input-type=module -e '
  import { readFile } from "node:fs/promises";
  import { loadTrustedPublicKeys, verifyPublicationIndex } from "./core/dist/publications/index.js";
  const [indexPath, keyPath] = process.argv.slice(1);
  const value = JSON.parse(await readFile(indexPath, "utf8"));
  const trusted_public_key = await loadTrustedPublicKeys(keyPath);
  if (!verifyPublicationIndex({ value, trusted_public_key })) process.exit(2);
' "${staging}/publications/current.json" "${public_key}"

while IFS= read -r -d '' publication_path; do
  "${node_runner}" "${core_cli}" publish verify \
    --publication "${publication_path}" \
    --public-key "${public_key}" >/dev/null
done < <(find "${staging}/publications" -mindepth 1 -maxdepth 1 -type d \
  -name 'pub_[a-f0-9]*' -print0 | sort -z)

recompute_root="$(mktemp -d)"
current_public_key="$("${node_runner}" -e '
  const crypto = require("node:crypto");
  const fs = require("node:fs");
  const path = require("node:path");
  const [publicationPath, trustPath] = process.argv.slice(1);
  const signature = JSON.parse(fs.readFileSync(path.join(publicationPath, "signature.json"), "utf8"));
  const metadata = fs.statSync(trustPath);
  const keyPaths = metadata.isDirectory()
    ? fs.readdirSync(trustPath).filter((name) => name.endsWith(".pem")).sort()
      .map((name) => path.join(trustPath, name))
    : [trustPath];
  for (const keyPath of keyPaths) {
    const key = crypto.createPublicKey(fs.readFileSync(keyPath));
    const identity = key.export({ type: "spki", format: "der" }).toString("base64");
    if (identity === signature.public_key_spki_base64) {
      process.stdout.write(keyPath);
      process.exit(0);
    }
  }
  process.exit(2);
' "${staging}/publications/${current_id}" "${public_key}")"
method_commit="$("${node_runner}" -e '
  const fs = require("node:fs");
  const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const commit = value.source_commit;
  if (typeof commit !== "string" || !/^[a-f0-9]{40}$/.test(commit)) process.exit(2);
  process.stdout.write(commit);
' "${staging}/publications/${current_id}/input-pack/method-release.json")"
git -C "${repo_dir}" cat-file -e "${method_commit}^{commit}"
method_parent="$(mktemp -d)"
method_checkout="${method_parent}/checkout"
git -C "${repo_dir}" worktree add --quiet --detach "${method_checkout}" "${method_commit}"
lock_delta="$(git -C "${repo_dir}" diff --numstat "${method_commit}"..HEAD -- core/pnpm-lock.yaml)"
if [[ -n "${lock_delta}" ]]; then
  read -r lock_additions lock_deletions _ <<<"${lock_delta}"
  if [[ "${lock_deletions}" != "0" || ! "${lock_additions}" =~ ^[0-9]+$ ]]; then
    printf 'Current dependencies are not an additive superset of the pinned Method lockfile\n' >&2
    exit 1
  fi
fi
if [[ ! -d "${repo_dir}/core/node_modules" ]]; then
  printf 'Installed core dependencies are unavailable for the offline recompute\n' >&2
  exit 1
fi
ln -s -- "${repo_dir}/core/node_modules" "${method_checkout}/core/node_modules"
(
  cd "${method_checkout}"
  "${repo_dir}/core/node_modules/.bin/tsx" core/src/cli/main.ts recompute \
    --bundle "${staging}/publications/${current_id}" \
    --clean "${recompute_root}/clean" \
    --public-key "${current_public_key}"
)
git -C "${repo_dir}" worktree remove --force "${method_checkout}"
method_checkout=
rm -rf -- "${method_parent}"
method_parent=
rm -rf -- "${recompute_root}"
recompute_root=

if [[ -d "${target_path}" ]]; then
  rmdir -- "${target_path}"
fi
mv -- "${staging}" "${target_path}"
staging=
printf 'AAN-TV restore verified: %s\n' "${target_path}"
