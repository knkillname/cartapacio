#!/usr/bin/env bash
# Shared strict verification gate for Cartapacio.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$ROOT"
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$(cd "$ROOT" && node -p "require('node:url').pathToFileURL(require.resolve('tsx')).href")}"
npm run format:check
npm run lint
npm run typecheck
npm run check:limits
npm test
npm run build
npm run docs:check
openspec validate --all --strict
node --import "$TSX_LOADER" scripts/coverage/check-spec-coverage.ts --links-only
if [ -x scripts/i18n/i18n.sh ]; then scripts/i18n/i18n.sh check; fi
