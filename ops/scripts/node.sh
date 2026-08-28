#!/usr/bin/env bash
set -euo pipefail

node_bin="${AAN_NODE_BIN:-$(command -v node || true)}"
if [[ -z "${node_bin}" || "${node_bin}" != /* || ! -x "${node_bin}" ]]; then
  printf 'AAN_NODE_BIN must name an absolute executable Node path\n' >&2
  exit 2
fi

required_version=v22.23.1
actual_version="$("${node_bin}" --version)"
if [[ "${actual_version}" != "${required_version}" ]]; then
  printf 'AAN_NODE_BIN must provide Node %s; found %s at %s\n' \
    "${required_version}" "${actual_version}" "${node_bin}" >&2
  exit 1
fi

exec "${node_bin}" "$@"
