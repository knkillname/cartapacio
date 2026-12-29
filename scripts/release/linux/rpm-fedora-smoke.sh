#!/usr/bin/env bash
# Validate a Cartapacio RPM in a Fedora container: install, launch via Xvfb,
# reinstall, verify user-data preservation, and uninstall.
set -euo pipefail

RPM_PATH="${1:-}"
WORKSPACE="${2:-/workspace}"
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$WORKSPACE/node_modules/tsx/dist/loader.mjs}"
[ -n "$RPM_PATH" ] && [ -f "$RPM_PATH" ] || {
  printf 'Usage: rpm-fedora-smoke.sh <rpm-path> [workspace]\n' >&2
  exit 2
}

fail() {
  printf 'Fedora RPM smoke failed: %s\n' "$*" >&2
  exit 1
}

dnf install -y --nogpgcheck "$RPM_PATH" xorg-x11-server-Xvfb nodejs mesa-dri-drivers \
  >/tmp/cartapacio-rpm-dnf.log 2>&1 || {
  cat /tmp/cartapacio-rpm-dnf.log >&2
  fail "dnf install"
}

for required in \
  /usr/bin/cartapacio \
  /usr/bin/cartapacio-mcp \
  /usr/lib64/cartapacio/cartapacio \
  /usr/share/applications/io.github.cartapacio.Cartapacio.desktop \
  /usr/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg \
  /usr/share/locale/es/LC_MESSAGES/cartapacio.mo \
  /usr/share/doc/cartapacio/LICENSE; do
  [ -e "$required" ] || fail "missing installed file $required"
done
[ -u /usr/lib64/cartapacio/chrome-sandbox ] || fail 'chrome-sandbox is not setuid after %post'
[ ! -e /etc/apparmor.d/io.github.cartapacio.Cartapacio ] || fail 'Debian AppArmor profile was installed'

if [ "$(id -u)" -eq 0 ]; then
  id cartapacio-rpm-test >/dev/null 2>&1 ||
    useradd -m -d /home/cartapacio-rpm-test cartapacio-rpm-test
  TEST_USER=cartapacio-rpm-test
  TEST_HOME=/home/cartapacio-rpm-test
  run_test() { runuser -u "$TEST_USER" -- "$@"; }
else
  TEST_USER=$(id -un)
  TEST_HOME="$HOME"
  run_test() { "$@"; }
fi

run_test bash -c '
  set -euo pipefail
  mkdir -p "$HOME/notebook" "$HOME/.config/cartapacio" "$HOME/.local/state/cartapacio"
  cat > "$HOME/notebook/cartapacio.toml" <<"CONFIG"
initial_page = "Welcome.md"
CONFIG
  cat > "$HOME/notebook/Welcome.md" <<"NOTE"
---
mime: application/x-cartapacio-note
title: Welcome
created: 2026-12-27T00:00:00+00:00
updated: 2026-12-27T00:00:00+00:00
---

# Welcome

Fedora RPM fixture page.
NOTE
  cat > "$HOME/.config/cartapacio/preferences.conf" <<"PREF"
version=2
color-theme=automatic
PREF
  cat > "$HOME/.local/state/cartapacio/state.conf" <<"STATE"
version=2
STATE
'

run_test env \
  HOME="$TEST_HOME" \
  XDG_CONFIG_HOME="$TEST_HOME/.config" \
  XDG_STATE_HOME="$TEST_HOME/.local/state" \
  XDG_DATA_HOME="$TEST_HOME/.local/share" \
  XDG_CACHE_HOME="$TEST_HOME/.cache" \
  xvfb-run -a node --import "$TSX_LOADER" "$WORKSPACE/scripts/release/linux/rpm-smoke.ts" \
    /usr/lib64/cartapacio/cartapacio "$TEST_HOME/notebook" \
  >/tmp/cartapacio-rpm-smoke.log 2>&1 || {
  cat /tmp/cartapacio-rpm-smoke.log >&2
  fail "packaged launch"
}

run_test bash -c 'cartapacio-mcp --version' >/tmp/cartapacio-rpm-mcp.log 2>&1 || {
  cat /tmp/cartapacio-rpm-mcp.log >&2
  fail 'cartapacio-mcp launcher'
}
grep -q 'cartapacio-mcp' /tmp/cartapacio-rpm-mcp.log || fail 'cartapacio-mcp version output'

BEFORE_STATE=$(run_test bash -c '
  sha256sum "$HOME/notebook/Welcome.md" \
    "$HOME/.config/cartapacio/preferences.conf" \
    "$HOME/.local/state/cartapacio/state.conf"
')
[ -s "$TEST_HOME/notebook/Welcome.md" ] || fail 'fixture notebook missing'

if ! dnf reinstall -y --nogpgcheck "$RPM_PATH" >/tmp/cartapacio-rpm-reinstall.log 2>&1; then
  cat /tmp/cartapacio-rpm-reinstall.log >&2
  fail "dnf reinstall"
fi
AFTER_REINSTALL=$(run_test bash -c '
  sha256sum "$HOME/notebook/Welcome.md" \
    "$HOME/.config/cartapacio/preferences.conf" \
    "$HOME/.local/state/cartapacio/state.conf"
')
[ "$BEFORE_STATE" = "$AFTER_REINSTALL" ] || fail 'reinstall changed user data'

if ! dnf remove -y cartapacio >/tmp/cartapacio-rpm-remove.log 2>&1; then
  cat /tmp/cartapacio-rpm-remove.log >&2
  fail "dnf remove"
fi
for removed in \
  /usr/bin/cartapacio \
  /usr/bin/cartapacio-mcp \
  /usr/lib64/cartapacio/cartapacio \
  /usr/share/applications/io.github.cartapacio.Cartapacio.desktop; do
  [ ! -e "$removed" ] || fail "file left after remove: $removed"
done
AFTER_REMOVE=$(run_test bash -c '
  sha256sum "$HOME/notebook/Welcome.md" \
    "$HOME/.config/cartapacio/preferences.conf" \
    "$HOME/.local/state/cartapacio/state.conf"
')
[ "$BEFORE_STATE" = "$AFTER_REMOVE" ] || fail 'remove changed user data'
if rpm -q cartapacio >/dev/null 2>&1; then fail 'RPM still installed after remove'; fi

printf 'Fedora RPM smoke passed\n'
