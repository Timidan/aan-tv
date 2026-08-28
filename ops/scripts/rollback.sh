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
