#!/usr/bin/env bash
# macOS CI installer/update smoke for an ad-hoc signed Cartapacio ZIP.
#
# Pull-request and main-branch macOS artifacts are ad-hoc signed rather than
# Developer ID signed/notarized, so Gatekeeper/stapler checks are stubbed here
# while checksum, real codesign verification, ditto extraction, MCP launcher,
# atomic replacement, repair, and user-data preservation run on macOS. Signed
# tag releases verify real Gatekeeper and notarization in finalize-macos.ts.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$(cd "$ROOT" && node -p "require('node:url').pathToFileURL(require.resolve('tsx')).href")}"
VERSION="${1:-}"
ARCH="${2:-}"
DIST="${3:-$ROOT/dist}"

[ -n "$VERSION" ] && [ -n "$ARCH" ] || {
  printf 'Usage: macos-ci-smoke.sh <version> <arch> [dist-dir]\n' >&2
  exit 2
}
[ -d "$DIST" ] || {
  printf 'macOS smoke dist directory missing: %s\n' "$DIST" >&2
  exit 1
}

DIST_ABS=$(cd "$DIST" && pwd -P)
ZIP_PATH="${DIST_ABS}/Cartapacio-${VERSION}-${ARCH}.zip"
CHECKSUM_PATH="${ZIP_PATH}.sha256"
[ -f "$ZIP_PATH" ] || { printf 'macOS ZIP missing: %s\n' "$ZIP_PATH" >&2; exit 1; }
[ -f "$CHECKSUM_PATH" ] || { printf 'macOS checksum missing: %s\n' "$CHECKSUM_PATH" >&2; exit 1; }
(cd "$DIST_ABS" && shasum -a 256 -c "$(basename "$CHECKSUM_PATH")") >/dev/null
unzip -tq "$ZIP_PATH" >/dev/null
unzip -l "$ZIP_PATH" | grep -q 'Cartapacio.app/Contents/MacOS/Cartapacio'
unzip -l "$ZIP_PATH" | grep -q 'Cartapacio.app/Contents/MacOS/cartapacio-mcp'
unzip -l "$ZIP_PATH" | grep -q 'Cartapacio.app/Contents/Resources/locale/cartapacio.es.json'

SMOKE_DIR=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-macos-smoke.XXXXXX")
cleanup() {
  rm -rf "$SMOKE_DIR"
}
trap cleanup EXIT

mkdir -p "$SMOKE_DIR/stubs" "$SMOKE_DIR/home"
cat >"$SMOKE_DIR/stubs/spctl" <<'STUB'
#!/bin/sh
exit 0
STUB
cat >"$SMOKE_DIR/stubs/xcrun" <<'STUB'
#!/bin/sh
exit 0
STUB
chmod 0755 "$SMOKE_DIR/stubs/spctl" "$SMOKE_DIR/stubs/xcrun"
export PATH="$SMOKE_DIR/stubs:$PATH"

PREFIX="$SMOKE_DIR/prefix"
run_install() {
  HOME="$SMOKE_DIR/home" \
    SHELL=/bin/zsh \
    CARTAPACIO_DOWNLOAD_BASE="file://${DIST_ABS}" \
    bash "$ROOT/install/install-macos.sh" \
      --version "$VERSION" \
      --prefix "$PREFIX" \
      --no-modify-path
}

run_install
"$PREFIX/bin/cartapacio-mcp" --version | grep -q 'cartapacio-mcp'
mkdir -p "$SMOKE_DIR/home/Documents/Notebook" \
  "$SMOKE_DIR/home/Library/Application Support/cartapacio/config" \
  "$SMOKE_DIR/home/smoke-notebook"
printf 'notebook\n' >"$SMOKE_DIR/home/Documents/Notebook/Journal.md"
printf 'preferences\n' >"$SMOKE_DIR/home/Library/Application Support/cartapacio/config/preferences.conf"
cat >"$SMOKE_DIR/home/smoke-notebook/cartapacio.toml" <<'CONFIG'
initial_page = "Welcome.md"
CONFIG
cat >"$SMOKE_DIR/home/smoke-notebook/Welcome.md" <<'NOTE'
---
mime: application/x-cartapacio-note
title: Welcome
created: 2026-12-28T00:00:00+00:00
updated: 2026-12-28T00:00:00+00:00
---

# Welcome

macOS packaged app smoke fixture.
NOTE
HOME="$SMOKE_DIR/home" node --import "$TSX_LOADER" "$ROOT/scripts/release/smoke/packaged-app-smoke.ts" \
  "$PREFIX/Cartapacio.app/Contents/MacOS/Cartapacio" \
  "$SMOKE_DIR/home/smoke-notebook"
BEFORE=$(shasum -a 256 \
  "$SMOKE_DIR/home/Documents/Notebook/Journal.md" \
  "$SMOKE_DIR/home/Library/Application Support/cartapacio/config/preferences.conf")

printf 'damaged\n' >"$PREFIX/Cartapacio.app/Contents/MacOS/damaged-marker"
run_install
[ ! -e "$PREFIX/Cartapacio.app/Contents/MacOS/damaged-marker" ] || {
  printf 'Reinstall did not replace damaged application bundle\n' >&2
  exit 1
}
[ -f "$PREFIX/Cartapacio.app/Contents/MacOS/Cartapacio" ] || {
  printf 'Reinstall did not restore Cartapacio executable\n' >&2
  exit 1
}
AFTER=$(shasum -a 256 \
  "$SMOKE_DIR/home/Documents/Notebook/Journal.md" \
  "$SMOKE_DIR/home/Library/Application Support/cartapacio/config/preferences.conf")
[ "$BEFORE" = "$AFTER" ] || {
  printf 'Reinstall changed user data\n' >&2
  exit 1
}
printf 'macOS installer update smoke passed for %s (%s)\n' "$VERSION" "$ARCH"
