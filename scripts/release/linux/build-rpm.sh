#!/usr/bin/env bash
# Build one Cartapacio RPM package from a staged Electron release tree.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)

STAGE="${CARTAPACIO_RPM_STAGE:-}"
VERSION="${CARTAPACIO_RPM_VERSION:-}"
ARCH="${CARTAPACIO_RPM_ARCH:-}"
OUTPUT="${CARTAPACIO_RPM_OUTPUT:-}"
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
    x86_64|amd64) ARCH=x86_64 ;;
    aarch64|arm64) ARCH=aarch64 ;;
    *) printf 'Unsupported RPM architecture: %s\n' "$(uname -m)" >&2; exit 1 ;;
  esac
fi
case "$ARCH" in
  x86_64|amd64) ARCH=x86_64 ;;
  aarch64|arm64) ARCH=aarch64 ;;
  *) printf 'Unsupported RPM architecture: %s\n' "$ARCH" >&2; exit 1 ;;
esac
command -v rpmbuild >/dev/null 2>&1 || { printf 'rpmbuild is required to build RPM packages\n' >&2; exit 1; }
command -v rpm >/dev/null 2>&1 || { printf 'rpm is required to validate RPM packages\n' >&2; exit 1; }

for required in cartapacio cartapacio-mcp lib/cartapacio/cartapacio \
  io.github.cartapacio.Cartapacio.desktop io.github.cartapacio.Cartapacio.svg LICENSE; do
  [ -e "$STAGE/$required" ] || { printf 'Staged release is missing %s\n' "$required" >&2; exit 1; }
done
if [ ! -d "$STAGE/share/locale" ] ||
  ! find "$STAGE/share/locale" -type f -path '*/LC_MESSAGES/cartapacio.mo' -print -quit | grep -q .; then
  printf 'Staged release is missing shipped locale catalogs\n' >&2
  exit 1
fi
[ -n "$OUTPUT" ] || OUTPUT="${ROOT}/dist/cartapacio-${VERSION}-1.${ARCH}.rpm"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-rpm.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/rpmbuild/BUILD" "$WORK/rpmbuild/BUILDROOT" "$WORK/rpmbuild/RPMS" \
  "$WORK/rpmbuild/SOURCES" "$WORK/rpmbuild/SPECS" "$WORK/rpmbuild/SRPMS"
cp "$ROOT/packaging/rpm/cartapacio.spec" "$WORK/rpmbuild/SPECS/cartapacio.spec"

RPMBUILD_LOG="$WORK/rpmbuild.log"
if ! rpmbuild -bb \
  --define "_topdir $WORK/rpmbuild" \
  --define "cartapacio_stage $STAGE" \
  --define "cartapacio_version $VERSION" \
  --define "debug_package %{nil}" \
  --target "$ARCH" \
  "$WORK/rpmbuild/SPECS/cartapacio.spec" >"$RPMBUILD_LOG" 2>&1; then
  cat "$RPMBUILD_LOG" >&2
  printf 'RPM build failed\n' >&2
  exit 1
fi

BUILT=$(find "$WORK/rpmbuild/RPMS" -type f -name '*.rpm' -print -quit)
[ -n "$BUILT" ] && [ -f "$BUILT" ] || { printf 'RPM build produced no package\n' >&2; exit 1; }
mkdir -p "$(dirname "$OUTPUT")"
cp "$BUILT" "$OUTPUT"
(cd "$(dirname "$OUTPUT")" && sha256sum "$(basename "$OUTPUT")" > "$(basename "$OUTPUT").sha256")
rpm -qp "$OUTPUT" >/dev/null
printf 'Built RPM package: %s\n' "$OUTPUT"
