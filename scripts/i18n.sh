#!/usr/bin/env bash
# GNU gettext tooling for Cartapacio source catalogs.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
CMD=${1:-check}
case "$CMD" in
  check)
    command -v msgfmt >/dev/null || { echo "msgfmt is required" >&2; exit 1; }
    test -f po/LINGUAS
    for locale in $(grep -v '^#' po/LINGUAS | grep -v '^$'); do
      po="po/$locale/LC_MESSAGES/cartapacio.po"
      test -f "$po" || { echo "Missing catalog: $po" >&2; exit 1; }
      msgfmt --check --check-format -o /dev/null "$po"
    done
    echo "Translation catalogs OK"
    ;;
  *) echo "Usage: scripts/i18n.sh check" >&2; exit 1 ;;
esac
