#!/usr/bin/env bash
# Translation catalog maintenance for Cartapacio.
#
# Source catalogs are UTF-8 text files only. Compiled .mo catalogs are written
# exclusively to ignored output directories or release staging, never into the
# tracked source tree.

set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"

DOMAIN="cartapacio"
POT="po/${DOMAIN}.pot"
DESKTOP_TEMPLATE="packaging/io.github.cartapacio.Cartapacio.desktop.in"

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

require_tools() {
  for tool in xgettext msgfmt; do
    command -v "$tool" >/dev/null 2>&1 || die "$tool is required (install gettext)"
  done
}

read_sources() {
  [ -f POTFILES ] || die "POTFILES is missing"
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      "" | \#*) continue ;;
    esac
    [ -f "$line" ] || die "POTFILES entry does not exist: $line"
    printf '%s\n' "$line"
  done <POTFILES
}

extract() {
  require_tools
  mkdir -p po
  local sources=()
  local desktop_sources=()
  while IFS= read -r source; do
    case "$source" in
      *.desktop.in) desktop_sources+=("$source") ;;
      *) sources+=("$source") ;;
    esac
  done < <(read_sources)
  [ "${#sources[@]}" -gt 0 ] || die "POTFILES lists no Rust sources"

  local version
  version=$(awk -F '"' '/^version = / { print $2; exit }' Cargo.toml)
  local tmp
  tmp=$(mktemp "${TMPDIR:-/tmp}/cartapacio-pot.XXXXXX")
  trap 'rm -f "$tmp"' RETURN
  xgettext \
    --language=Rust \
    --from-code=UTF-8 \
    --keyword=t:1 \
    --keyword=tn:1,2 \
    --keyword=tf:1 \
    --keyword=tnf:1,2 \
    --add-comments=TRANSLATORS: \
    --package-name=cartapacio \
    --package-version="$version" \
    --output="$tmp" \
    "${sources[@]}"
  if [ "${#desktop_sources[@]}" -gt 0 ]; then
    xgettext \
      --language=Desktop \
      --from-code=UTF-8 \
      --join-existing \
      --output="$tmp" \
      "${desktop_sources[@]}"
  fi
  mv "$tmp" "$POT"
  trap - RETURN
  printf 'Updated %s\n' "$POT"
}

list_catalogs() {
  find po -mindepth 3 -maxdepth 3 -path "po/*/LC_MESSAGES/*.po" -type f | sort
}

compile_catalogs() {
  require_tools
  local output=${1:-target/locale}
  mkdir -p "$output"
  local compiled=0
  while IFS= read -r po_file; do
    [ -n "$po_file" ] || continue
    local locale
    locale=$(basename "$(dirname "$(dirname "$po_file")")")
    local target="$output/$locale/LC_MESSAGES/${DOMAIN}.mo"
    mkdir -p "$(dirname "$target")"
    msgfmt --check --check-format -o "$target" "$po_file"
    compiled=$((compiled + 1))
  done < <(list_catalogs)
  printf 'Compiled %d catalog(s) into %s\n' "$compiled" "$output"
}

compile_desktop() {
  require_tools
  local output=${1:-target/cartapacio.desktop}
  mkdir -p "$(dirname "$output")"
  local staging
  staging=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-desktop.XXXXXX")
  trap 'rm -rf "$staging"' RETURN
  : >"$staging/LINGUAS"
  if [ -f po/LINGUAS ]; then
    local locale po_file
    while IFS= read -r locale || [ -n "$locale" ]; do
      case "$locale" in
        "" | \#*) continue ;;
      esac
      po_file="po/${locale}/LC_MESSAGES/${DOMAIN}.po"
      [ -f "$po_file" ] || die "missing catalog for locale listed in po/LINGUAS: $locale"
      cp "$po_file" "$staging/${locale}.po"
      printf '%s\n' "$locale" >>"$staging/LINGUAS"
    done < po/LINGUAS
  fi
  msgfmt --desktop --template="$DESKTOP_TEMPLATE" -d "$staging" -o "$output"
  rm -rf "$staging"
  trap - RETURN
  printf 'Generated %s\n' "$output"
}

check() {
  require_tools
  [ -f "$POT" ] || die "$POT is missing; run scripts/i18n.sh extract"
  msgfmt --check-format -o /dev/null "$POT"
  read_sources >/dev/null
  local checked=0
  while IFS= read -r po_file; do
    [ -n "$po_file" ] || continue
    msgfmt --check --check-format -o /dev/null "$po_file"
    checked=$((checked + 1))
  done < <(list_catalogs)
  if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    local tracked
    while IFS= read -r tracked; do
      if [ -n "$tracked" ] && [ -e "$tracked" ]; then
        die "compiled .mo catalogs and generated .desktop entries must not be tracked: $tracked"
      fi
    done < <(git ls-files -- '*.mo' 'packaging/*.desktop')
  fi
  printf 'Checked %s and %d catalog(s)\n' "$POT" "$checked"
}

usage() {
  cat <<'EOF'
Usage: scripts/i18n.sh COMMAND [ARG]

Commands:
  extract              Regenerate po/cartapacio.pot from POTFILES
  check                Validate the template, catalogs, and source-only rules
  compile [DIR]        Compile po/*/LC_MESSAGES/*.po into DIR (default target/locale)
  desktop [FILE]       Generate the localized desktop entry (default target/cartapacio.desktop)
EOF
}

case "${1:-}" in
  extract) extract ;;
  check) check ;;
  compile) compile_catalogs "${2:-target/locale}" ;;
  desktop) compile_desktop "${2:-target/cartapacio.desktop}" ;;
  *) usage; exit 1 ;;
esac
