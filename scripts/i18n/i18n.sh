#!/usr/bin/env bash
# GNU gettext tooling wrapper for Cartapacio.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$(cd "$ROOT" && node -p "require('node:url').pathToFileURL(require.resolve('tsx')).href")}"
exec node --import "$TSX_LOADER" "$ROOT/scripts/i18n/i18n.ts" "$@"
