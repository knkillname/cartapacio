#!/usr/bin/env bash
# GNU gettext tooling wrapper for Cartapacio.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
exec node "$ROOT/scripts/i18n.mjs" "$@"
