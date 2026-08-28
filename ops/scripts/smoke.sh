#!/usr/bin/env bash
set -euo pipefail

base_url=
api_base_url=
web_base_url=
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
node_runner="${script_dir}/node.sh"
"${node_runner}" --version >/dev/null
usage() {
  printf 'Usage: %s --base-url <origin> | --api-base-url <origin> --web-base-url <origin>\n' "$0" >&2
}
while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --base-url) base_url="${2:-}"; shift 2 ;;
    --api-base-url) api_base_url="${2:-}"; shift 2 ;;
    --web-base-url) web_base_url="${2:-}"; shift 2 ;;
    *) usage; exit 2 ;;
  esac
done
if [[ -n "${base_url}" ]]; then
  if [[ -n "${api_base_url}" || -n "${web_base_url}" ]]; then usage; exit 2; fi
  api_base_url="${base_url}"
  web_base_url="${base_url}"
fi
if [[ -z "${api_base_url}" || -z "${web_base_url}" ]]; then usage; exit 2; fi
normalize_origin() {
  "${node_runner}" -e '
  const value = new URL(process.argv[1]);
  if (!["http:", "https:"].includes(value.protocol) || value.username || value.password
    || value.pathname !== "/" || value.search || value.hash) process.exit(2);
  process.stdout.write(value.origin);
' "$1"
}
api_base_url="$(normalize_origin "${api_base_url}")"
web_base_url="$(normalize_origin "${web_base_url}")"

smoke_root="$(mktemp -d)"
cleanup() { rm -rf -- "${smoke_root}"; }
trap cleanup EXIT

fetch_from() {
  local origin="$1"
  local route="$2"
  local output="$3"
  curl --silent --show-error --fail --max-time 15 \
    --header 'accept: application/json, text/html' \
    --output "${output}" "${origin}${route}"
}

fetch_api() { fetch_from "${api_base_url}" "$1" "$2"; }
fetch_web() { fetch_from "${web_base_url}" "$1" "$2"; }

fetch_api '/.well-known/aan-tv.json' "${smoke_root}/well-known.json"
fetch_api '/v1/status' "${smoke_root}/status.json"
fetch_api '/v1/publications/current' "${smoke_root}/current.json"
fetch_api '/v1/openapi.json' "${smoke_root}/openapi.json"
current_id="$("${node_runner}" -e '
  const fs = require("node:fs");
  const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const id = value.current_publication_id;
  if (typeof id !== "string" || !/^pub_[a-f0-9]{64}$/.test(id) || value.signature_verified !== true) process.exit(2);
  process.stdout.write(id);
' "${smoke_root}/current.json")"

fetch_api "/v1/publications/${current_id}" "${smoke_root}/publication.json"
fetch_api "/v1/publications/${current_id}/input-pack" "${smoke_root}/input-pack.json"
fetch_api "/v1/network?publication=${current_id}" "${smoke_root}/network.json"
fetch_api "/v1/tape?publication=${current_id}" "${smoke_root}/tape.json"
fetch_api "/v1/method?publication=${current_id}" "${smoke_root}/method.json"
fetch_api "/v1/coverage?publication=${current_id}" "${smoke_root}/coverage.json"
fetch_api '/feed/tape.json' "${smoke_root}/tape-feed.json"
fetch_api '/feed/editions.json' "${smoke_root}/edition-feed.json"

for route in / /tape /network /editions /method /coverage /corrections /status /dispute /developers; do
  safe_name="$(printf '%s' "${route}" | tr '/?' '__')"
  fetch_web "${route}" "${smoke_root}/web-${safe_name}.html"
done

not_found_status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
  --max-time 15 "${api_base_url}/v1/does-not-exist")"
if [[ "${not_found_status}" != "404" ]]; then
  printf 'Read API unknown route returned %s instead of 404\n' "${not_found_status}" >&2
  exit 1
fi
headers="$(curl --silent --show-error --head --max-time 15 "${web_base_url}/")"
if ! printf '%s' "${headers}" | rg -qi '^x-content-type-options:[[:space:]]*nosniff'; then
  printf 'Public web response is missing X-Content-Type-Options\n' >&2
  exit 1
fi
printf 'AAN-TV HTTP smoke passed for Publication %s (api=%s web=%s)\n' \
  "${current_id}" "${api_base_url}" "${web_base_url}"
