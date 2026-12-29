#!/usr/bin/env bash
# Build a Linux Electron release tarball, checksum, Debian and RPM packages, and locale assets.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
TSX_LOADER="${CARTAPACIO_TSX_LOADER:-$(cd "$ROOT" && node -p "require('node:url').pathToFileURL(require.resolve('tsx')).href")}"
VERSION=$(node -p "require('${ROOT}/package.json').version")
ARCH=""
OUTPUT_DIR="$ROOT/dist"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --arch) ARCH=$2; shift 2 ;;
    --output|--output-dir) OUTPUT_DIR=$2; shift 2 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
  esac
done
if [ -z "$ARCH" ]; then
  case "$(uname -m)" in
    x86_64|amd64) ARCH=x86_64 ;;
    aarch64|arm64) ARCH=aarch64 ;;
    *) printf 'Unsupported architecture: %s\n' "$(uname -m)" >&2; exit 1 ;;
  esac
fi
case "$ARCH" in
  x86_64|amd64) ARCH=x86_64; DEB_ARCH=amd64 ;;
  aarch64|arm64) ARCH=aarch64; DEB_ARCH=arm64 ;;
  *) printf 'Unsupported architecture: %s\n' "$ARCH" >&2; exit 1 ;;
esac

OUT_DIR="${CARTAPACIO_OUT_DIR:-$ROOT/out}"
ELECTRON_DIST="${CARTAPACIO_ELECTRON_DIST:-$ROOT/node_modules/electron/dist}"
if [ "${CARTAPACIO_SKIP_BUILD:-0}" != "1" ]; then
  (cd "$ROOT" && npm run build)
fi
[ -f "$OUT_DIR/main/index.js" ] || { printf 'Renderer/main build output missing: %s/main/index.js\n' "$OUT_DIR" >&2; exit 1; }
[ -f "$OUT_DIR/main/mcp.js" ] || { printf 'MCP server build output missing: %s/main/mcp.js\n' "$OUT_DIR" >&2; exit 1; }
[ -x "$ELECTRON_DIST/electron" ] || { printf 'Electron runtime missing: %s/electron (set CARTAPACIO_ELECTRON_DIST)\n' "$ELECTRON_DIST" >&2; exit 1; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-release.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
node --import "$TSX_LOADER" "$ROOT/scripts/i18n/i18n.ts" check
node --import "$TSX_LOADER" "$ROOT/scripts/i18n/i18n.ts" extract >/dev/null
node --import "$TSX_LOADER" "$ROOT/scripts/i18n/i18n.ts" compile "$WORK/locale"
node --import "$TSX_LOADER" "$ROOT/scripts/i18n/i18n.ts" desktop "$WORK/io.github.cartapacio.Cartapacio.desktop"

TOP="$WORK/cartapacio-linux-${ARCH}"
mkdir -p "$TOP/lib/cartapacio" "$TOP/share/locale"
cp -a "$ELECTRON_DIST/." "$TOP/lib/cartapacio/"
if [ -f "$TOP/lib/cartapacio/electron" ]; then
  mv "$TOP/lib/cartapacio/electron" "$TOP/lib/cartapacio/cartapacio"
fi
[ -f "$TOP/lib/cartapacio/cartapacio" ] || { printf 'Electron binary not found in %s\n' "$ELECTRON_DIST" >&2; exit 1; }
rm -f "$TOP/lib/cartapacio/resources/default_app.asar"
mkdir -p "$TOP/lib/cartapacio/resources/app/out" "$TOP/lib/cartapacio/resources/locale"
cp -a "$OUT_DIR/." "$TOP/lib/cartapacio/resources/app/out/"
cat > "$TOP/lib/cartapacio/resources/app/package.json" <<APPJSON
{
  "name": "cartapacio",
  "productName": "Cartapacio",
  "version": "${VERSION}",
  "description": "Personal desktop wiki for local Markdown pages",
  "main": "out/main/index.js",
  "type": "module",
  "license": "MIT"
}
APPJSON

cat > "$TOP/cartapacio" <<'LAUNCHER'
#!/usr/bin/env bash
set -euo pipefail
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
if [ -d "$SELF_DIR/lib/cartapacio" ]; then
  APP_DIR="$SELF_DIR/lib/cartapacio"
  ROOT_DIR="$SELF_DIR"
elif [ -d "$SELF_DIR/../lib/cartapacio" ]; then
  ROOT_DIR=$(cd "$SELF_DIR/.." && pwd -P)
  APP_DIR="$ROOT_DIR/lib/cartapacio"
elif [ -d "$SELF_DIR/../lib64/cartapacio" ]; then
  ROOT_DIR=$(cd "$SELF_DIR/.." && pwd -P)
  APP_DIR="$ROOT_DIR/lib64/cartapacio"
else
  printf 'Cartapacio application bundle is missing\n' >&2
  exit 1
fi
if [ -d "$ROOT_DIR/share/locale" ] && [ -z "${CARTAPACIO_LOCALEDIR:-}" ]; then
  export CARTAPACIO_LOCALEDIR="$ROOT_DIR/share/locale"
fi
exec "$APP_DIR/cartapacio" "$@"
LAUNCHER
chmod 0755 "$TOP/cartapacio"

cat > "$TOP/cartapacio-mcp" <<'MCP_LAUNCHER'
#!/usr/bin/env bash
set -euo pipefail
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
if [ -d "$SELF_DIR/lib/cartapacio" ]; then
  APP_DIR="$SELF_DIR/lib/cartapacio"
elif [ -d "$SELF_DIR/../lib/cartapacio" ]; then
  APP_DIR=$(cd "$SELF_DIR/../lib/cartapacio" && pwd -P)
elif [ -d "$SELF_DIR/../lib64/cartapacio" ]; then
  APP_DIR=$(cd "$SELF_DIR/../lib64/cartapacio" && pwd -P)
else
  printf 'Cartapacio application bundle is missing\n' >&2
  exit 1
fi
ENTRY="$APP_DIR/resources/app/out/main/mcp.js"
[ -f "$ENTRY" ] || { printf 'Cartapacio MCP server entry is missing\n' >&2; exit 1; }
if ! command -v node >/dev/null 2>&1; then
  printf 'Node.js 22 or newer is required for cartapacio-mcp\n' >&2
  exit 1
fi
NODE_MAJOR=$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || printf '0')
if [ "${NODE_MAJOR:-0}" -lt 22 ] 2>/dev/null; then
  printf 'Node.js 22 or newer is required for cartapacio-mcp (found %s)\n' "$(node --version 2>/dev/null || printf unknown)" >&2
  exit 1
fi
exec node "$ENTRY" "$@"
MCP_LAUNCHER
chmod 0755 "$TOP/cartapacio-mcp"
install -m 0644 "$WORK/io.github.cartapacio.Cartapacio.desktop" "$TOP/io.github.cartapacio.Cartapacio.desktop"
install -m 0644 "$ROOT/assets/app-icon.svg" "$TOP/io.github.cartapacio.Cartapacio.svg"
install -m 0644 "$ROOT/LICENSE" "$TOP/LICENSE"

while IFS= read -r locale || [ -n "${locale:-}" ]; do
  locale=${locale%%#*}
  locale=$(printf '%s' "$locale" | tr -d '[:space:]')
  [ -n "$locale" ] || continue
  mkdir -p "$TOP/share/locale/${locale}/LC_MESSAGES"
  cp "$WORK/locale/${locale}/LC_MESSAGES/cartapacio.mo" "$TOP/share/locale/${locale}/LC_MESSAGES/cartapacio.mo"
  cp "$WORK/locale/cartapacio.${locale}.json" "$TOP/share/locale/cartapacio.${locale}.json"
  cp "$WORK/locale/cartapacio.${locale}.json" "$TOP/lib/cartapacio/resources/locale/cartapacio.${locale}.json"
done < "$ROOT/po/LINGUAS"

mkdir -p "$OUTPUT_DIR"
ARCHIVE="cartapacio-linux-${ARCH}.tar.gz"
tar --sort=name --owner=0 --group=0 --numeric-owner -C "$WORK" -czf "$OUTPUT_DIR/${ARCHIVE}" "cartapacio-linux-${ARCH}"
(cd "$OUTPUT_DIR" && sha256sum "${ARCHIVE}" > "${ARCHIVE}.sha256")
DEB_OUTPUT="$OUTPUT_DIR/cartapacio_${VERSION}_${DEB_ARCH}.deb"
CARTAPACIO_DEB_STAGE="$TOP" CARTAPACIO_DEB_VERSION="$VERSION" CARTAPACIO_DEB_ARCH="$DEB_ARCH" \
  CARTAPACIO_DEB_OUTPUT="$DEB_OUTPUT" bash "$ROOT/scripts/release/linux/build-deb.sh"
RPM_OUTPUT="$OUTPUT_DIR/cartapacio-${VERSION}-1.${ARCH}.rpm"
CARTAPACIO_RPM_STAGE="$TOP" CARTAPACIO_RPM_VERSION="$VERSION" CARTAPACIO_RPM_ARCH="$ARCH" \
  CARTAPACIO_RPM_OUTPUT="$RPM_OUTPUT" bash "$ROOT/scripts/release/linux/build-rpm.sh"
printf 'Release assets written to %s\n' "$OUTPUT_DIR"
