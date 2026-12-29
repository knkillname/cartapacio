#!/usr/bin/env bash
# Cross-platform strict verification gate shared by macOS CI runners.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
npm run format:check
npm run lint
npm run typecheck
npm run check:limits
npm test
npm run build
npm run docs:check
openspec validate --all --strict
node scripts/check-spec-coverage.mjs --links-only
if [ -x scripts/i18n.sh ]; then scripts/i18n.sh check; fi
