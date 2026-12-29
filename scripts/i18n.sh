#!/usr/bin/env bash
# GNU gettext tooling wrapper for Cartapacio.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$ROOT/node_modules/tsx/dist/loader.mjs}"
exec node --import "$TSX_LOADER" "$ROOT/scripts/i18n.ts" "$@"
