#!/usr/bin/env bash
set -euo pipefail

umask 077

root=
destination=
public_key=
check_only=0
prune=0

usage() {
  printf 'Usage: %s --root <state-root> [--destination <empty-path>] --public-key <PEM-or-trust-directory> [--check] [--prune]\n' "$0" >&2
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --root) root="${2:-}"; shift 2 ;;
    --destination) destination="${2:-}"; shift 2 ;;
    --public-key) public_key="${2:-}"; shift 2 ;;
    --check) check_only=1; shift ;;
    --prune) prune=1; shift ;;
    *) usage; exit 2 ;;
  esac
done

if [[ -z "${root}" || -z "${public_key}" ]]; then
  usage
  exit 2
fi
for command_name in cp find flock git realpath rg sha256sum sqlite3; do
  command -v "${command_name}" >/dev/null 2>&1 || {
    printf 'Missing backup command: %s\n' "${command_name}" >&2
    exit 1
  }
done

root="$(realpath -e -- "${root}")"
if [[ "${root}" == "/" ]]; then
  printf 'Refusing to use the filesystem root as AAN-TV state\n' >&2
  exit 2
fi
public_key="$(realpath -e -- "${public_key}")"
trust_files=()
if [[ -d "${public_key}" ]]; then
  while IFS= read -r -d '' trust_file; do trust_files+=("${trust_file}"); done \
    < <(find "${public_key}" -mindepth 1 -maxdepth 1 -type f -name '*.pem' -print0 | sort -z)
else
  trust_files+=("${public_key}")
fi
if [[ "${#trust_files[@]}" -eq 0 ]]; then
  printf 'The backup trust path contains no public-key PEM files\n' >&2
  exit 2
fi
for trust_file in "${trust_files[@]}"; do
  if ! rg -q '^-----BEGIN PUBLIC KEY-----$' "${trust_file}"; then
    printf 'The backup trust path contains a non-public PEM: %s\n' "${trust_file}" >&2
    exit 2
  fi
done

database_path="${AAN_DATABASE_PATH:-${root}/db/aan-tv.sqlite}"
database_path="$(realpath -e -- "${database_path}")"
case "${database_path}" in
  "${root}"/*) ;;
  *) printf 'Database path is outside the state root\n' >&2; exit 2 ;;
esac

required_directories=(raw publications operations intake)
for relative_path in "${required_directories[@]}"; do
  if [[ ! -d "${root}/${relative_path}" ]]; then
    printf 'Backup source directory is missing: %s\n' "${root}/${relative_path}" >&2
    exit 1
  fi
done

integrity="$(sqlite3 "${database_path}" 'PRAGMA quick_check;')"
if [[ "${integrity}" != "ok" ]]; then
  printf 'SQLite quick_check failed before backup\n' >&2
  exit 1
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
node_runner="${script_dir}/node.sh"
"${node_runner}" --version >/dev/null
core_cli="${repo_dir}/core/dist/cli/main.js"
if [[ ! -f "${core_cli}" ]]; then
  printf 'Built core CLI is missing: %s\n' "${core_cli}" >&2
  exit 1
fi

if [[ -f "${root}/publications/current.json" ]]; then
  "${node_runner}" --input-type=module -e '
    import { readFile } from "node:fs/promises";
    import { loadTrustedPublicKeys, verifyPublicationIndex } from "./core/dist/publications/index.js";
    const [indexPath, keyPath] = process.argv.slice(1);
    const value = JSON.parse(await readFile(indexPath, "utf8"));
    const trusted_public_key = await loadTrustedPublicKeys(keyPath);
    if (!verifyPublicationIndex({ value, trusted_public_key })) process.exit(2);
  ' "${root}/publications/current.json" "${public_key}"
  current_id="$("${node_runner}" -e '
    const fs = require("node:fs");
    const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const id = value?.index?.current_publication_id;
    if (typeof id !== "string" || !/^pub_[a-f0-9]{64}$/.test(id)) process.exit(2);
    process.stdout.write(id);
  ' "${root}/publications/current.json")"
  "${node_runner}" "${core_cli}" publish verify \
    --publication "${root}/publications/${current_id}" \
    --public-key "${public_key}" >/dev/null
fi

if [[ "${check_only}" -eq 1 ]]; then
  printf 'AAN-TV backup preflight passed for %s\n' "${root}"
  exit 0
fi

backup_parent="${root}/backups"
mkdir -p -- "${backup_parent}"
if [[ -z "${destination}" ]]; then
  destination="${backup_parent}/backup-$(date -u +%Y%m%dT%H%M%SZ)"
else
  destination="$(realpath -m -- "${destination}")"
fi
if [[ "${destination}" == "/" || "${destination}" == "${root}" || -e "${destination}" ]]; then
  printf 'Backup destination must be a new, specific path: %s\n' "${destination}" >&2
  exit 2
fi
case "${destination}" in
  "${root}"/backups/*) ;;
  "${root}"/*)
    printf 'A backup inside the state root must be under its backups directory: %s\n' \
      "${destination}" >&2
    exit 2
    ;;
esac
destination_parent="$(dirname -- "${destination}")"
mkdir -p -- "${destination_parent}"
destination_parent="$(realpath -e -- "${destination_parent}")"
destination="${destination_parent}/$(basename -- "${destination}")"
staging="${destination_parent}/.backup-staging-$(basename -- "${destination}")-$$"
if [[ "${staging}" == *"'"* || "${staging}" == *$'\n'* ]]; then
  printf 'Backup destination contains unsupported characters\n' >&2
  exit 2
fi
if [[ -e "${staging}" ]]; then
  printf 'Backup staging path already exists: %s\n' "${staging}" >&2
  exit 1
fi
cleanup() {
  if [[ -n "${staging:-}" && -d "${staging}" ]]; then
    rm -rf -- "${staging}"
  fi
}
trap cleanup EXIT

exec 9>"$(dirname -- "${database_path}")/worker.lock"
flock 9
mkdir -p -- "${staging}/db" "${staging}/trust"
sqlite3 "${database_path}" 'PRAGMA wal_checkpoint(TRUNCATE);' >/dev/null
sqlite3 "${database_path}" ".backup '${staging}/db/aan-tv.sqlite'"
for relative_path in "${required_directories[@]}"; do
  cp -a -- "${root}/${relative_path}" "${staging}/${relative_path}"
done
for trust_file in "${trust_files[@]}"; do
  trust_name="$(basename -- "${trust_file}")"
  cp -- "${trust_file}" "${staging}/trust/${trust_name}"
  chmod 0444 "${staging}/trust/${trust_name}"
done

commit="$(git -C "${repo_dir}" rev-parse HEAD)"
created_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
"${node_runner}" -e '
  const fs = require("node:fs");
  const [path, createdAt, commit] = process.argv.slice(1);
  fs.writeFileSync(path, JSON.stringify({
    schema_version: 1,
    created_at: createdAt,
    source_commit: commit,
    database: "db/aan-tv.sqlite",
    verification_trust_snapshot: "trust/",
    includes: ["raw", "publications", "operations", "intake"],
  }, null, 2) + "\n", { mode: 0o600 });
' "${staging}/backup.json" "${created_at}" "${commit}"

(
  cd "${staging}"
  find . -type f ! -name manifest.sha256 -print0 \
    | LC_ALL=C sort -z \
    | xargs -0 -r sha256sum
) >"${staging}/manifest.sha256"
(
  cd "${staging}"
  sha256sum --check --quiet manifest.sha256
)
mv -- "${staging}" "${destination}"
staging=
printf 'AAN-TV backup complete: %s\n' "${destination}"

if [[ "${prune}" -eq 1 ]]; then
  retention_days="${AAN_BACKUP_RETENTION_DAYS:-7}"
  if [[ ! "${retention_days}" =~ ^[1-9][0-9]*$ ]]; then
    printf 'AAN_BACKUP_RETENTION_DAYS must be a positive integer\n' >&2
    exit 2
  fi
  while IFS= read -r -d '' expired_path; do
    if [[ "${expired_path}" != "${destination}" ]]; then
      rm -rf -- "${expired_path}"
      printf 'Pruned expired backup: %s\n' "${expired_path}"
    fi
  done < <(find "${backup_parent}" -mindepth 1 -maxdepth 1 -type d \
    -name 'backup-[0-9]*T[0-9]*Z' -mtime "+${retention_days}" -print0)
fi

if [[ -n "${AAN_OFFHOST_BACKUP_HOOK:-}" ]]; then
  hook="$(realpath -e -- "${AAN_OFFHOST_BACKUP_HOOK}")"
  if [[ ! -x "${hook}" ]]; then
    printf 'Off-host backup hook is not executable: %s\n' "${hook}" >&2
    exit 1
  fi
  "${hook}" "${destination}"
  printf 'Off-host backup hook completed\n'
fi
