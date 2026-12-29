#!/usr/bin/env bash
# Validate package.json version, optional release tag, and CHANGELOG.md release metadata.
#
# Usage:
#   scripts/release/check-release-metadata.sh [--root DIR] [EXPECTED_TAG]
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
TAG=""

die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

while [ "$#" -gt 0 ]; do
  case "$1" in
    --root)
      [ "$#" -ge 2 ] || die "--root requires a directory"
      ROOT=$2
      shift 2
      ;;
    --root=*) ROOT=${1#*=}; shift ;;
    -h|--help)
      printf 'Usage: %s [--root DIR] [EXPECTED_TAG]\n' "$0"
      exit 0
      ;;
    -*) die "unknown option: $1" ;;
    *)
      [ -z "$TAG" ] || die "unexpected extra argument: $1"
      TAG=$1
      shift
      ;;
  esac
done

[ -d "$ROOT" ] || die "project root does not exist: $ROOT"
PACKAGE_JSON="$ROOT/package.json"
CHANGELOG="$ROOT/CHANGELOG.md"
[ -f "$PACKAGE_JSON" ] || die "missing $PACKAGE_JSON"
[ -f "$CHANGELOG" ] || die "missing $CHANGELOG"

VERSION=$(node - "$PACKAGE_JSON" <<'NODE'
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
process.stdout.write(typeof pkg.version === 'string' ? pkg.version : '');
NODE
)
[ -n "$VERSION" ] || die "package.json does not declare a package version"
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?$ ]]; then
  die "package.json version is not semver-like: $VERSION"
fi

if [ -n "$TAG" ]; then
  NORMALIZED_TAG=${TAG#v}
  [ -n "$NORMALIZED_TAG" ] || die "release tag is empty"
  if [ "$NORMALIZED_TAG" != "$VERSION" ]; then
    die "tag $TAG does not match package.json version $VERSION"
  fi
fi

SECTION_FOUND=0
while IFS= read -r line || [ -n "$line" ]; do
  if [[ "$line" == "## [${VERSION}] - "* ]]; then
    DATE=${line#"## [${VERSION}] - "}
    if [[ "$DATE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
      SECTION_FOUND=1
      break
    fi
  fi
done < "$CHANGELOG"
[ "$SECTION_FOUND" -eq 1 ] || die "CHANGELOG.md is missing a dated section '## [${VERSION}] - YYYY-MM-DD'"

COMPARISON_FOUND=0
UNRELEASED_FOUND=0
while IFS= read -r line || [ -n "$line" ]; do
  [[ "$line" == "[${VERSION}]:"* ]] && COMPARISON_FOUND=1
  [[ "$line" == "[Unreleased]:"* ]] && UNRELEASED_FOUND=1
done < "$CHANGELOG"
[ "$COMPARISON_FOUND" -eq 1 ] || die "CHANGELOG.md is missing the comparison link '[${VERSION}]:'"
[ "$UNRELEASED_FOUND" -eq 1 ] || die "CHANGELOG.md is missing the '[Unreleased]:' comparison link"

printf 'Release metadata valid for version %s\n' "$VERSION"
