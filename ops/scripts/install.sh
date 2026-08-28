#!/usr/bin/env bash
set -euo pipefail

root=
owner="${USER:-}"
group="$(id -gn)"
check_only=0
system_install=0

usage() {
  printf 'Usage: %s --root <staging-root> [--owner <user>] [--group <group>] [--check] [--system]\n' "$0" >&2
}
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --root) root="${2:-}"; shift 2 ;;
    --owner) owner="${2:-}"; shift 2 ;;
    --group) group="${2:-}"; shift 2 ;;
    --check) check_only=1; shift ;;
    --system) system_install=1; shift ;;
    *) usage; exit 2 ;;
  esac
done
if [[ -z "${root}" ]]; then usage; exit 2; fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(cd -- "${script_dir}/../.." && pwd)"
unit_dir="${repo_dir}/ops/systemd"

for unit in aan-tv-worker aan-tv-api aan-tv-intake aan-tv-web; do
  rg -q '^User=aan-tv$' "${unit_dir}/${unit}.service"
  rg -q '^NoNewPrivileges=true$' "${unit_dir}/${unit}.service"
  rg -q '^ProtectSystem=strict$' "${unit_dir}/${unit}.service"
done
for unit in aan-tv-api aan-tv-intake aan-tv-web; do
  rg -q '/ops/scripts/node\.sh' "${unit_dir}/${unit}.service" || {
    printf 'Service unit bypasses the pinned Node launcher: %s\n' "${unit}" >&2
    exit 1
  }
done
health_writes="$(rg '^ReadWritePaths=' "${unit_dir}/aan-tv-health.service")"
if [[ "${health_writes}" != 'ReadWritePaths=-/var/lib/aan-tv/operations' ]]; then
  printf 'Health monitor write boundary drifted\n' >&2
  exit 1
fi
if ! rg -q '^ExecStart=/usr/bin/flock --nonblock --conflict-exit-code 75 /var/lib/aan-tv/db/worker\.lock ' \
  "${unit_dir}/aan-tv-health.service" \
  || ! rg -q '^SuccessExitStatus=75$' "${unit_dir}/aan-tv-health.service"; then
  printf 'Health monitor does not share the worker lock safely\n' >&2
  exit 1
fi
if rg -q '^ReadWritePaths=' "${unit_dir}/aan-tv-api.service" \
  || rg -q '^ReadWritePaths=' "${unit_dir}/aan-tv-web.service"; then
  printf 'API and web units must not receive a writable state path\n' >&2
  exit 1
fi
intake_writes="$(rg '^ReadWritePaths=' "${unit_dir}/aan-tv-intake.service")"
if [[ "${intake_writes}" != 'ReadWritePaths=-/var/lib/aan-tv/intake' ]]; then
  printf 'Intake unit write boundary drifted\n' >&2
  exit 1
fi
for required_write in db raw publications operations intake; do
  rg -q -- "-/var/lib/aan-tv/${required_write}([[:space:]]|$)" \
    "${unit_dir}/aan-tv-worker.service" || {
      printf 'Worker unit is missing its %s write boundary\n' "${required_write}" >&2
      exit 1
    }
done

systemd-analyze verify "${unit_dir}"/*.service "${unit_dir}"/*.timer >/dev/null
for script in "${script_dir}"/*.sh; do bash -n "${script}"; done

root="$(realpath -m -- "${root}")"
if [[ "${root}" == "/" && "${system_install}" -ne 1 ]]; then
  printf 'A system-root install requires the explicit --system flag\n' >&2
  exit 2
fi
if [[ "${root}" != "/" && "${system_install}" -eq 1 ]]; then
  printf -- '--system is valid only with --root /\n' >&2
  exit 2
fi
if [[ "${check_only}" -eq 1 ]]; then
  printf 'AAN-TV install preflight passed; no filesystem change made under %s\n' "${root}"
  exit 0
fi
if [[ -z "${owner}" || -z "${group}" ]]; then
  printf 'Install owner and group are required\n' >&2
  exit 2
fi

state_root="${root%/}/var/lib/aan-tv"
config_root="${root%/}/etc/aan-tv"
release_root="${root%/}/opt/aan-tv/releases"
systemd_root="${root%/}/etc/systemd/system"
caddy_root="${root%/}/etc/caddy"

install -d -m 0750 -o "${owner}" -g "${group}" \
  "${state_root}" \
  "${state_root}/db" \
  "${state_root}/raw" \
  "${state_root}/publications" \
  "${state_root}/operations" \
  "${state_root}/backups" \
  "${state_root}/editorial" \
  "${state_root}/editorial/editions" \
  "${state_root}/editorial/corrections" \
  "${release_root}"
install -d -m 0700 -o "${owner}" -g "${group}" \
  "${state_root}/intake" \
  "${config_root}" \
  "${config_root}/signing" \
  "${config_root}/signing/trusted" \
  "${config_root}/intake" \
  "${config_root}/hooks"
install -d -m 0755 "${systemd_root}" "${caddy_root}"

if [[ ! -f "${state_root}/db/worker.lock" ]]; then
  install -m 0640 -o "${owner}" -g "${group}" /dev/null "${state_root}/db/worker.lock"
fi

if [[ ! -f "${config_root}/aan-tv.env" ]]; then
  install -m 0640 -o "${owner}" -g "${group}" \
    "${repo_dir}/ops/env/aan-tv.env.example" "${config_root}/aan-tv.env"
fi
for unit_path in "${unit_dir}"/*.service "${unit_dir}"/*.timer; do
  install -m 0644 "${unit_path}" "${systemd_root}/$(basename -- "${unit_path}")"
done
install -m 0644 "${repo_dir}/ops/caddy/Caddyfile.example" "${caddy_root}/Caddyfile.aan-tv.example"

if [[ "${system_install}" -eq 1 ]]; then
  systemctl daemon-reload
fi
printf 'AAN-TV filesystem and unit definitions installed under %s; no service was enabled\n' "${root}"
