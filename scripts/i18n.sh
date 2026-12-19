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
SHIPPED_LOCALES=()

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

require_tools() {
  for tool in xgettext msgfmt msgcat msgcmp; do
    command -v "$tool" >/dev/null 2>&1 || die "$tool is required (install gettext)"
  done
}

read_sources() {
  [ -f POTFILES ] || die "POTFILES is missing"
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    case "$line" in
      "" | \#*) continue ;;
    esac
    [ -f "$line" ] || die "POTFILES entry does not exist: $line"
    printf '%s\n' "$line"
  done <POTFILES
}

require_inventory_entry() {
  local sources=$1
  local expected=$2
  printf '%s\n' "$sources" | grep -Fxq -- "$expected" ||
    die "POTFILES must include $expected"
}

load_shipped_locales() {
  [ -f po/LINGUAS ] || die "po/LINGUAS is missing"
  SHIPPED_LOCALES=()
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    case "$line" in
      "" | \#*) continue ;;
    esac
    local existing
    for existing in "${SHIPPED_LOCALES[@]}"; do
      [ "$existing" != "$line" ] || die "duplicate locale in po/LINGUAS: $line"
    done
    SHIPPED_LOCALES+=("$line")
  done <po/LINGUAS
}

extract_to() {
  local output=$1
  local rust_sources=()
  local desktop_sources=()
  local shell_sources=()
  local source
  while IFS= read -r source; do
    case "$source" in
      *.desktop.in) desktop_sources+=("$source") ;;
      *.sh) shell_sources+=("$source") ;;
      *) rust_sources+=("$source") ;;
    esac
  done < <(read_sources)
  [ "${#rust_sources[@]}" -gt 0 ] || die "POTFILES lists no Rust sources"

  local version
  version=$(awk -F '"' '/^version = / { print $2; exit }' Cargo.toml)
  # GNU gettext does not ship a Rust scanner in every supported release; the C
  # scanner recognizes Rust string literals and the t()/tn()/tf()/tnf() calls
  # extracted here through the documented keywords.
  xgettext \
    --language=C \
    --from-code=UTF-8 \
    --keyword=t:1 \
    --keyword=tn:1,2 \
    --keyword=tf:1 \
    --keyword=tnf:1,2 \
    --add-comments=TRANSLATORS: \
    --package-name=cartapacio \
    --package-version="$version" \
    --output="$output" \
    "${rust_sources[@]}"
  if [ "${#desktop_sources[@]}" -gt 0 ]; then
    xgettext \
      --language=Desktop \
      --from-code=UTF-8 \
      --join-existing \
      --output="$output" \
      "${desktop_sources[@]}"
  fi
  if [ "${#shell_sources[@]}" -gt 0 ]; then
    xgettext \
      --language=Shell \
      --from-code=UTF-8 \
      --keyword=translate:1 \
      --keyword=translate_format:1 \
      --add-comments=TRANSLATORS: \
      --join-existing \
      --output="$output" \
      "${shell_sources[@]}"
  fi
}

normalize_template() {
  local input=$1
  local output=$2
  msgcat --no-location --sort-output --output-file="$output" "$input"
  sed -i '1,/^$/d' "$output"
}

extract() {
  require_tools
  mkdir -p po
  local tmp
  tmp=$(mktemp "${TMPDIR:-/tmp}/cartapacio-pot.XXXXXX")
  extract_to "$tmp"
  mv "$tmp" "$POT"
  printf 'Updated %s\n' "$POT"
}

list_catalogs() {
  find po -mindepth 3 -maxdepth 3 -path "po/*/LC_MESSAGES/*.po" -type f | sort
}

catalog_locale() {
  local po_file=$1
  basename "$(dirname "$(dirname "$po_file")")"
}

shipped_catalog() {
  local locale=$1
  local po_file="po/${locale}/LC_MESSAGES/${DOMAIN}.po"
  [ -f "$po_file" ] || die "missing catalog for locale listed in po/LINGUAS: $locale"
  printf '%s\n' "$po_file"
}

header_value() {
  local po_file=$1
  local field=$2
  awk -v field="$field" '
    BEGIN { header = 0 }
    /^msgid ""$/ { header = 1; next }
    header && /^msgstr ""$/ { next }
    header && /^$/ { exit }
    header {
      prefix = "\"" field ":"
      if (index($0, prefix) == 1) {
        value = substr($0, length(prefix) + 1)
        sub(/^[ \t]*/, "", value)
        sub(/\\n"$/, "", value)
        print value
        exit
      }
    }
  ' "$po_file"
}

validate_catalog_headers() {
  local po_file=$1
  local locale=$2
  local language
  local content_type
  local plural_forms
  language=$(header_value "$po_file" "Language")
  [ -n "$language" ] || die "$po_file is missing Language header"
  [ "$language" = "$locale" ] ||
    die "$po_file Language header '$language' does not match locale '$locale'"
  content_type=$(header_value "$po_file" "Content-Type")
  if ! printf '%s\n' "$content_type" | grep -Eiq 'charset=UTF-8'; then
    die "$po_file must declare UTF-8 Content-Type"
  fi
  plural_forms=$(header_value "$po_file" "Plural-Forms")
  [ -n "$plural_forms" ] || die "$po_file is missing Plural-Forms header"
  if ! printf '%s\n' "$plural_forms" |
    grep -Eq '^nplurals=[0-9]+;[[:space:]]*plural=.+;$'; then
    die "$po_file has invalid Plural-Forms header"
  fi
}

compile_catalogs() {
  require_tools
  load_shipped_locales
  local output=${1:-target/locale}
  mkdir -p "$output"
  local compiled=0
  local locale
  for locale in "${SHIPPED_LOCALES[@]}"; do
    local po_file
    po_file=$(shipped_catalog "$locale")
    local target="$output/$locale/LC_MESSAGES/${DOMAIN}.mo"
    mkdir -p "$(dirname "$target")"
    msgfmt --check --check-format -o "$target" "$po_file"
    compiled=$((compiled + 1))
  done
  printf 'Compiled %d catalog(s) into %s\n' "$compiled" "$output"
}

compile_desktop() {
  require_tools
  load_shipped_locales
  local output=${1:-target/cartapacio.desktop}
  mkdir -p "$(dirname "$output")"
  local staging
  staging=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-desktop.XXXXXX")
  : >"$staging/LINGUAS"
  local locale
  for locale in "${SHIPPED_LOCALES[@]}"; do
    local po_file
    po_file=$(shipped_catalog "$locale")
    cp "$po_file" "$staging/${locale}.po"
    printf '%s\n' "$locale" >>"$staging/LINGUAS"
  done
  msgfmt --desktop --template="$DESKTOP_TEMPLATE" -d "$staging" -o "$output"
  rm -rf "$staging"
  printf 'Generated %s\n' "$output"
}

check() {
  require_tools
  [ -f "$POT" ] || die "$POT is missing; run scripts/i18n.sh extract"
  msgfmt --check-format -o /dev/null "$POT"
  local listed_sources
  listed_sources=$(read_sources)
  require_inventory_entry "$listed_sources" "install.sh"
  require_inventory_entry "$listed_sources" "$DESKTOP_TEMPLATE"
  load_shipped_locales

  local tmp_dir
  tmp_dir=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-check.XXXXXX")
  extract_to "$tmp_dir/fresh.pot"
  normalize_template "$POT" "$tmp_dir/current.norm.pot"
  normalize_template "$tmp_dir/fresh.pot" "$tmp_dir/fresh.norm.pot"
  if ! cmp -s "$tmp_dir/current.norm.pot" "$tmp_dir/fresh.norm.pot"; then
    rm -rf "$tmp_dir"
    die "$POT is stale; run scripts/i18n.sh extract"
  fi
  rm -rf "$tmp_dir"

  local checked=0
  local po_file
  while IFS= read -r po_file; do
    [ -n "$po_file" ] || continue
    msgfmt --check --check-format -o /dev/null "$po_file"
    validate_catalog_headers "$po_file" "$(catalog_locale "$po_file")"
    checked=$((checked + 1))
  done < <(list_catalogs)

  local locale
  for locale in "${SHIPPED_LOCALES[@]}"; do
    local shipped_po
    shipped_po=$(shipped_catalog "$locale")
    local comparison
    if ! comparison=$(msgcmp --no-fuzzy-matching "$shipped_po" "$POT" 2>&1); then
      printf '%s\n' "$comparison" >&2
      die "shipped catalog is incomplete or fuzzy: $shipped_po"
    fi
  done

  if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    local tracked
    while IFS= read -r tracked; do
      if [ -n "$tracked" ] && [ -e "$tracked" ]; then
        die "compiled .mo catalogs and generated .desktop entries must not be tracked: $tracked"
      fi
    done < <(git ls-files -- '*.mo' '*.desktop')
  fi
  while IFS= read -r generated; do
    [ -n "$generated" ] && die "compiled .mo catalogs must not be stored under po/: $generated"
  done < <(find po -type f -name '*.mo' -print 2>/dev/null)

  printf 'Checked %s and %d catalog(s) (%d shipped)\n' \
    "$POT" "$checked" "${#SHIPPED_LOCALES[@]}"
}

usage() {
  cat <<'EOF'
Usage: scripts/i18n.sh COMMAND [ARG]

Commands:
  extract              Regenerate po/cartapacio.pot from POTFILES
  check                Validate the template, catalogs, and source-only rules
  compile [DIR]        Compile shipped po/*/LC_MESSAGES/*.po into DIR (default target/locale)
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
