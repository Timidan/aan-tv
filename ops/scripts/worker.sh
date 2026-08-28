#!/usr/bin/env bash
set -euo pipefail

umask 027

required_environment=(
  AAN_STATE_ROOT
  AAN_DATABASE_PATH
  AAN_RAW_ROOT
  AAN_PUBLICATION_ROOT
  AAN_OPERATIONAL_STATUS_PATH
  AAN_INTAKE_ROOT
  AAN_PUBLIC_KEY_PATH
  AAN_PRIVATE_KEY_PATH
  AAN_KEY_ID
  AAN_PUBLISHER_ID
)
for variable_name in "${required_environment[@]}"; do
  if [[ -z "${!variable_name:-}" ]]; then
    printf 'Missing required environment variable: %s\n' "${variable_name}" >&2
    exit 2
  fi
done

publication_mode="${AAN_PUBLICATION_MODE:-candidate}"
if [[ "${publication_mode}" != "candidate" && "${publication_mode}" != "current" ]]; then
  printf 'AAN_PUBLICATION_MODE must be candidate or current\n' >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
core_cli="${repo_dir}/core/dist/cli/main.js"
node_runner="${script_dir}/node.sh"
if [[ ! -f "${core_cli}" ]]; then
  printf 'Built core CLI is missing: %s\n' "${core_cli}" >&2
  exit 1
fi
"${node_runner}" --version >/dev/null

for required_path in \
  "$(dirname -- "${AAN_DATABASE_PATH}")" \
  "${AAN_RAW_ROOT}" \
  "${AAN_PUBLICATION_ROOT}" \
  "$(dirname -- "${AAN_OPERATIONAL_STATUS_PATH}")" \
  "${AAN_INTAKE_ROOT}"; do
  if [[ ! -d "${required_path}" ]]; then
    printf 'Required state directory is missing: %s\n' "${required_path}" >&2
    exit 1
  fi
done

lock_path="$(dirname -- "${AAN_DATABASE_PATH}")/worker.lock"
exec 9>"${lock_path}"
if ! flock --nonblock 9; then
  printf 'Another AAN-TV worker holds %s; this run is coalesced\n' "${lock_path}"
  exit 0
fi

utc_day="$(date -u +%Y-%m-%d)"
attempt_id="${AAN_ATTEMPT_ID:-daily-${utc_day}}"
idempotency_key="${AAN_IDEMPOTENCY_KEY:-${attempt_id}}"
run_root="$(dirname -- "${AAN_OPERATIONAL_STATUS_PATH}")/runs/${attempt_id}"
mkdir -p -- "${run_root}"

run_stage() {
  local stage="$1"
  shift
  local output_path="${run_root}/${stage}.json"
  local error_path="${run_root}/${stage}.err"
  local stage_status=0
  "$@" >"${output_path}" 2>"${error_path}" || stage_status=$?
  if [[ "${stage_status}" -eq 0 ]]; then
    rm -f -- "${error_path}"
    printf 'stage=%s state=complete output=%s\n' "${stage}" "${output_path}"
    return 0
  fi
  printf 'stage=%s state=failed exit=%s\n' "${stage}" "${stage_status}" >&2
  if [[ -s "${error_path}" ]]; then
    tail -n 20 -- "${error_path}" >&2
  fi
  return "${stage_status}"
}

cd "${repo_dir}/core"
run_stage migrate "${node_runner}" "${core_cli}" db migrate --database "${AAN_DATABASE_PATH}"
run_stage recover "${node_runner}" "${core_cli}" source recover \
  --state-root "${AAN_STATE_ROOT}" --database "${AAN_DATABASE_PATH}"
run_stage dispute-retain "${node_runner}" "${core_cli}" dispute retain --spool "${AAN_INTAKE_ROOT}"
run_stage dispute-ingest "${node_runner}" "${core_cli}" dispute ingest \
  --spool "${AAN_INTAKE_ROOT}" --database "${AAN_DATABASE_PATH}"

capture_output="${run_root}/capture.json"
capture_error="${run_root}/capture.err"
set +e
"${node_runner}" "${core_cli}" source capture \
  --state-root "${AAN_STATE_ROOT}" \
  --database "${AAN_DATABASE_PATH}" \
  --raw "${AAN_RAW_ROOT}" \
  --idempotency-key "${idempotency_key}" \
  --attempt-id "${attempt_id}" \
  >"${capture_output}" 2>"${capture_error}"
capture_status=$?
set -e
if [[ "${capture_status}" -eq 3 ]]; then
  printf 'stage=capture state=withheld output=%s\n' "${capture_output}"
  rm -f -- "${capture_error}"
  exit 0
fi
if [[ "${capture_status}" -ne 0 ]]; then
  printf 'stage=capture state=failed exit=%s\n' "${capture_status}" >&2
  if [[ -s "${capture_error}" ]]; then
    tail -n 20 -- "${capture_error}" >&2
  fi
  exit "${capture_status}"
fi
rm -f -- "${capture_error}"
printf 'stage=capture state=complete output=%s\n' "${capture_output}"

probe_report="${AAN_RAW_ROOT}/${attempt_id}/probe-report.json"
if [[ ! -f "${probe_report}" ]]; then
  printf 'Captured attempt is missing its probe report: %s\n' "${probe_report}" >&2
  exit 1
fi
observed_at="$("${node_runner}" -e '
  const fs = require("node:fs");
  const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  if (typeof value.observed_at !== "string") process.exit(2);
  process.stdout.write(value.observed_at);
' "${probe_report}")"

run_stage identity "${node_runner}" "${core_cli}" identity build \
  --database "${AAN_DATABASE_PATH}" --attempt "${attempt_id}"
run_stage trace "${node_runner}" "${core_cli}" trace build \
  --database "${AAN_DATABASE_PATH}" --attempt "${attempt_id}"
run_stage observe "${node_runner}" "${core_cli}" observe \
  --database "${AAN_DATABASE_PATH}" --attempt "${attempt_id}" --at "${observed_at}"
run_stage explain "${node_runner}" "${core_cli}" explain \
  --database "${AAN_DATABASE_PATH}" --attempt "${attempt_id}" --window current --format json

publish_arguments=(
  publish build
  --database "${AAN_DATABASE_PATH}"
  --status "${AAN_OPERATIONAL_STATUS_PATH}"
  --attempt "${attempt_id}"
  --out "${AAN_PUBLICATION_ROOT}"
  --key "${AAN_PRIVATE_KEY_PATH}"
  --trusted-public-keys "${AAN_PUBLIC_KEY_PATH}"
  --key-id "${AAN_KEY_ID}"
  --publisher "${AAN_PUBLISHER_ID}"
  --promotion "${publication_mode}"
)
if [[ -n "${AAN_EDITORIAL_ROOT:-}" && -d "${AAN_EDITORIAL_ROOT}" ]]; then
  publish_arguments+=(--editorial-root "${AAN_EDITORIAL_ROOT}")
fi
if [[ -f "${AAN_PUBLICATION_ROOT}/current.json" ]]; then
  predecessor="$("${node_runner}" -e '
    const fs = require("node:fs");
    const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const id = value?.index?.current_publication_id;
    if (typeof id !== "string" || !/^pub_[a-f0-9]{64}$/.test(id)) process.exit(2);
    process.stdout.write(id);
  ' "${AAN_PUBLICATION_ROOT}/current.json")"
  publish_arguments+=(--predecessor "${predecessor}")
fi

run_stage publish "${node_runner}" "${core_cli}" "${publish_arguments[@]}"
printf 'worker state=complete attempt=%s publication_mode=%s\n' "${attempt_id}" "${publication_mode}"
