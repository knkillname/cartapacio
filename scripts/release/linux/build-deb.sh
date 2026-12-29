#!/usr/bin/env bash
# Build one Cartapacio Debian package from a staged Electron release tree.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)

STAGE="${CARTAPACIO_DEB_STAGE:-}"
VERSION="${CARTAPACIO_DEB_VERSION:-}"
ARCH="${CARTAPACIO_DEB_ARCH:-}"
OUTPUT="${CARTAPACIO_DEB_OUTPUT:-}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --stage) STAGE=$2; shift 2 ;;
    --version) VERSION=$2; shift 2 ;;
    --arch) ARCH=$2; shift 2 ;;
    --output) OUTPUT=$2; shift 2 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
  esac
done

[ -n "$STAGE" ] && [ -d "$STAGE" ] || { printf 'Missing staged release directory\n' >&2; exit 1; }
[ -n "$VERSION" ] || VERSION=$(node -p "require('${ROOT}/package.json').version")
if [ -z "$ARCH" ]; then
  case "$(uname -m)" in
    x86_64|amd64) ARCH=amd64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) printf 'Unsupported Debian architecture: %s\n' "$(uname -m)" >&2; exit 1 ;;
  esac
fi
for required in cartapacio cartapacio-mcp lib/cartapacio/cartapacio io.github.cartapacio.Cartapacio.desktop io.github.cartapacio.Cartapacio.svg LICENSE; do
  [ -e "$STAGE/$required" ] || { printf 'Staged release is missing %s\n' "$required" >&2; exit 1; }
done
if [ ! -d "$STAGE/share/locale" ] || ! find "$STAGE/share/locale" -mindepth 1 -maxdepth 1 -type d | grep -q .; then
  printf 'Staged release is missing shipped locale catalogs\n' >&2
  exit 1
fi
[ -n "$OUTPUT" ] || OUTPUT="${ROOT}/dist/cartapacio_${VERSION}_${ARCH}.deb"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-deb.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
PKG="$WORK/cartapacio_${VERSION}_${ARCH}"
mkdir -p "$PKG/DEBIAN" "$PKG/usr/bin" "$PKG/usr/lib" "$PKG/usr/share/applications" \
  "$PKG/usr/share/icons/hicolor/scalable/apps" "$PKG/usr/share/locale" \
  "$PKG/usr/share/doc/cartapacio" "$PKG/etc/apparmor.d"

install -m 0755 "$STAGE/cartapacio" "$PKG/usr/bin/cartapacio"
install -m 0755 "$STAGE/cartapacio-mcp" "$PKG/usr/bin/cartapacio-mcp"
cp -a "$STAGE/lib/cartapacio" "$PKG/usr/lib/cartapacio"
install -m 0644 "$STAGE/io.github.cartapacio.Cartapacio.desktop" \
  "$PKG/usr/share/applications/io.github.cartapacio.Cartapacio.desktop"
install -m 0644 "$STAGE/io.github.cartapacio.Cartapacio.svg" \
  "$PKG/usr/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg"
if [ -d "$STAGE/share/locale" ]; then
  cp -a "$STAGE/share/locale/." "$PKG/usr/share/locale/"
fi
[ -f "$STAGE/LICENSE" ] && install -m 0644 "$STAGE/LICENSE" "$PKG/usr/share/doc/cartapacio/LICENSE"
if command -v gzip >/dev/null 2>&1; then
  printf 'cartapacio (%s) unstable; urgency=medium\n\n  * Release %s.\n\n -- Cartapacio Contributors <cartapacio@users.noreply.github.com>  %s\n' \
    "$VERSION" "$VERSION" "$(date -R)" | gzip -9n > "$PKG/usr/share/doc/cartapacio/changelog.gz"
fi
install -m 0644 "$ROOT/packaging/apparmor/io.github.cartapacio.Cartapacio" \
  "$PKG/etc/apparmor.d/io.github.cartapacio.Cartapacio"

# Compute shared-library dependencies from the real Electron binary when available.
shlibs_depends() {
  local binary=$1
  command -v dpkg-shlibdeps >/dev/null 2>&1 || return 0
  [ -f "$binary" ] && [ "$(head -c 4 "$binary" 2>/dev/null | od -An -tx1 | tr -d ' \n')" = "7f454c46" ] || return 0
  mkdir -p "$PKG/debian"
  printf 'Source: cartapacio\n\nPackage: cartapacio\nArchitecture: any\n' > "$PKG/debian/control"
  local output
  output=$(cd "$PKG" && dpkg-shlibdeps -O usr/lib/cartapacio/cartapacio --ignore-missing-info 2>/dev/null || true)
  rm -rf "$PKG/debian"
  printf '%s\n' "${output#shlibs:Depends=}"
}

merge_depends() {
  local merged=$1
  local dependencies=$2
  local name entry
  while IFS= read -r entry; do
    entry=$(printf '%s' "$entry" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
    [ -n "$entry" ] || continue
    name=${entry%% *}
    case ", $merged," in
      *", $name, "* | *", $name "*) ;;
      *) merged="$merged, $entry" ;;
    esac
  done < <(printf '%s' "$dependencies" | tr ',' '\n')
  printf '%s' "$merged"
}

INSTALLED_SIZE=$(du -sk "$PKG/usr" | cut -f1)
BASE_DEPENDS="libgtk-3-0t64, libnss3, libasound2t64, libgbm1, libxss1, libxtst6, libatspi2.0-0, nodejs"
SHLIBS_DEPENDS=$(shlibs_depends "$PKG/usr/lib/cartapacio/cartapacio")
DEPENDS=$BASE_DEPENDS
if [ -n "$SHLIBS_DEPENDS" ]; then
  DEPENDS=$(merge_depends "$BASE_DEPENDS" "$SHLIBS_DEPENDS")
fi
sed \
  -e "s/@VERSION@/${VERSION}/g" \
  -e "s/@ARCHITECTURE@/${ARCH}/g" \
  -e "s/@INSTALLED_SIZE@/${INSTALLED_SIZE}/g" \
  -e "s/@DEPENDS@/${DEPENDS}/g" \
  "$ROOT/packaging/debian/control.in" > "$PKG/DEBIAN/control"

cat > "$PKG/DEBIAN/postinst" <<'POSTINST'
#!/bin/sh
set -e
if [ -f /usr/lib/cartapacio/chrome-sandbox ]; then
  chmod 4755 /usr/lib/cartapacio/chrome-sandbox || true
fi
if command -v apparmor_parser >/dev/null 2>&1 && [ -f /etc/apparmor.d/io.github.cartapacio.Cartapacio ]; then
  apparmor_parser -r /etc/apparmor.d/io.github.cartapacio.Cartapacio || true
fi
exit 0
POSTINST
chmod 0755 "$PKG/DEBIAN/postinst"

# Record md5 checksums for every installed regular file.
(cd "$PKG" && find etc usr -type f -print0 | sort -z | xargs -0 md5sum > DEBIAN/md5sums)
chmod 0644 "$PKG/DEBIAN/md5sums"

mkdir -p "$(dirname "$OUTPUT")"
if dpkg-deb --help 2>&1 | grep -q -- '--root-owner-group'; then
  dpkg-deb --root-owner-group --build "$PKG" "$OUTPUT" >/dev/null
else
  if command -v fakeroot >/dev/null 2>&1; then
    fakeroot dpkg-deb --build "$PKG" "$OUTPUT" >/dev/null
  else
    dpkg-deb --build "$PKG" "$OUTPUT" >/dev/null
  fi
fi
(cd "$(dirname "$OUTPUT")" && sha256sum "$(basename "$OUTPUT")" > "$(basename "$OUTPUT").sha256")
dpkg-deb --info "$OUTPUT" >/dev/null
printf 'Built Debian package: %s\n' "$OUTPUT"
