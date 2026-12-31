#!/usr/bin/env bash
# Cartapacio one-line macOS installer and updater.
#
# Downloads the architecture-specific ZIP and SHA-256 checksum from GitHub
# Releases, verifies the checksum and ad-hoc code signature, then atomically
# installs or updates Cartapacio.app and the cartapacio-mcp launcher while
# preserving notebooks and user data outside the application bundle. Releases
# are not notarized; the installer prints how to allow the app if macOS blocks it.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash -s -- --version 1.0.0

set -euo pipefail

REPO="${CARTAPACIO_REPO:-knkillname/cartapacio}"
VERSION="${CARTAPACIO_VERSION:-}"
DEV=0
PREFIX="${HOME}/Applications"
MODIFY_PATH=1
SHOW_HELP=0
DOWNLOAD_TOOL=""
CHECKSUM_TOOL=""
TMP_DIR=""
STAGED_APP=""
BACKUP_APP=""
TEMP_MCP=""
APP_PATH=""
BASE_URL=""

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

require_tool() {
  local tool=$1
  local message=$2
  command -v "$tool" >/dev/null 2>&1 || die "$message"
}

usage() {
  cat <<'USAGE'
Install or update Cartapacio from GitHub Releases on macOS.

Usage:
  install-macos.sh [OPTIONS]

Options:
  --version VERSION     Install a specific release (for example 1.0.0 or v1.0.0)
  --prefix DIR          Install under DIR (default: $HOME/Applications)
  --no-modify-path      Do not add DIR/bin to your shell rc file
  --dev                 Install the latest development build from main (unstable; use at your own risk)
  -h, --help            Show this help

Note:
  Releases are ad-hoc signed and not notarized. If macOS blocks the app, allow it
  in System Settings > Privacy & Security > Open Anyway.
USAGE
}

select_download_tool() {
  DOWNLOAD_TOOL=""
  if command -v curl >/dev/null 2>&1; then
    DOWNLOAD_TOOL="curl"
  elif command -v wget >/dev/null 2>&1; then
    DOWNLOAD_TOOL="wget"
  fi
}

select_checksum_tool() {
  CHECKSUM_TOOL=""
  if command -v shasum >/dev/null 2>&1; then
    CHECKSUM_TOOL="shasum"
  elif command -v sha256sum >/dev/null 2>&1; then
    CHECKSUM_TOOL="sha256sum"
  fi
}

fetch() {
  local url=$1
  local destination=$2
  if [ "$DOWNLOAD_TOOL" = "curl" ]; then
    curl -fsSL --retry 3 -o "$destination" "$url"
  else
    wget -q -O "$destination" "$url"
  fi
}

fetch_api() {
  local url=$1
  if [ "$DOWNLOAD_TOOL" = "curl" ]; then
    curl -fsSL --retry 3 -H 'Accept: application/vnd.github+json' "$url"
  else
    wget -q -O - --header='Accept: application/vnd.github+json' "$url"
  fi
}

cleanup() {
  local status=$?
  if [ -n "$BACKUP_APP" ] && [ -e "$BACKUP_APP" ] && [ ! -e "$APP_PATH" ]; then
    mv "$BACKUP_APP" "$APP_PATH" || true
  fi
  [ -z "$TMP_DIR" ] || rm -rf "$TMP_DIR"
  [ -z "$STAGED_APP" ] || rm -rf "$STAGED_APP"
  [ -z "$BACKUP_APP" ] || rm -rf "$BACKUP_APP"
  [ -z "$TEMP_MCP" ] || rm -f "$TEMP_MCP"
  exit "$status"
}

OPTION_ERROR=""
OPTION_ARGUMENT=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --version)
      if [ "$#" -lt 2 ]; then
        OPTION_ERROR="version-requires-value"
        break
      fi
      VERSION=$2
      shift 2
      ;;
    --version=*)
      VERSION=${1#*=}
      shift
      ;;
    --prefix)
      if [ "$#" -lt 2 ]; then
        OPTION_ERROR="prefix-requires-value"
        break
      fi
      PREFIX=$2
      shift 2
      ;;
    --prefix=*)
      PREFIX=${1#*=}
      shift
      ;;
    --no-modify-path)
      MODIFY_PATH=0
      shift
      ;;
    --dev)
      DEV=1
      shift
      ;;
    -h | --help)
      SHOW_HELP=1
      break
      ;;
    *)
      OPTION_ERROR="unknown-option"
      OPTION_ARGUMENT=$1
      break
      ;;
  esac
done

case "$OPTION_ERROR" in
  version-requires-value) die "--version requires a value" ;;
  prefix-requires-value) die "--prefix requires a value" ;;
  unknown-option) die "unknown option: $OPTION_ARGUMENT (run with --help for usage)" ;;
esac
if [ "$SHOW_HELP" -eq 1 ]; then
  usage
  exit 0
fi
[ -n "$PREFIX" ] || die "--prefix must not be empty"
if [ "$DEV" -eq 1 ] && [ -n "$VERSION" ]; then
  die "--dev cannot be combined with --version"
fi
if [ "$DEV" -eq 1 ]; then
  VERSION=dev
  printf '%s\n' "Warning: development builds come from the latest main branch, may be unstable or lose data, and are used at your own risk." >&2
fi
if [ -n "$VERSION" ]; then
  VERSION=${VERSION#v}
  [ -n "$VERSION" ] || die "--version must not be empty"
fi

case "$(uname -s)" in
  Darwin) ;;
  *) die "Cartapacio only supports macOS (detected $(uname -s))." ;;
esac

case "$(uname -m)" in
  arm64 | aarch64) ARCH="arm64" ;;
  x86_64 | amd64) ARCH="x64" ;;
  *)
    die "Unsupported CPU architecture: $(uname -m). Supported: arm64, x86_64."
    ;;
esac

select_download_tool
[ -n "$DOWNLOAD_TOOL" ] || die "Either curl or wget is required to download Cartapacio."
select_checksum_tool
[ -n "$CHECKSUM_TOOL" ] || die "shasum or sha256sum is required to verify the download."
for tool in ditto codesign; do
  require_tool "$tool" "$tool is required to install and verify Cartapacio on macOS."
done

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-macos-install.XXXXXX")
trap cleanup EXIT

if [ -z "$VERSION" ]; then
  API_URL="https://api.github.com/repos/${REPO}/releases/latest"
  if ! LATEST_JSON=$(fetch_api "$API_URL"); then
    die "Could not resolve the latest Cartapacio release. Check your connection or publish a release tag first."
  fi
  TAG=$(printf '%s\n' "$LATEST_JSON" |
    sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' |
    head -n 1)
  VERSION=${TAG#v}
  [ -n "$VERSION" ] || die "Could not determine the latest Cartapacio release tag."
fi

if [ -n "${CARTAPACIO_DOWNLOAD_BASE:-}" ]; then
  BASE_URL=${CARTAPACIO_DOWNLOAD_BASE%/}
elif [ "$DEV" -eq 1 ]; then
  BASE_URL="https://github.com/${REPO}/releases/download/dev"
else
  BASE_URL="https://github.com/${REPO}/releases/download/v${VERSION}"
fi

ARCHIVE_NAME="Cartapacio-${VERSION}-${ARCH}.zip"
printf 'Downloading Cartapacio (%s)...\n' "$VERSION"
if ! fetch "${BASE_URL}/${ARCHIVE_NAME}" "${TMP_DIR}/${ARCHIVE_NAME}"; then
  if [ "$DEV" -eq 1 ]; then
    die "Could not download the latest development build from the dev prerelease for ${ARCH}."
  fi
  die "Could not download Cartapacio ${VERSION}. Check that the release exists for ${ARCH}."
fi
if ! fetch "${BASE_URL}/${ARCHIVE_NAME}.sha256" "${TMP_DIR}/${ARCHIVE_NAME}.sha256"; then
  die "Could not download the checksum for ${ARCHIVE_NAME}."
fi

printf 'Verifying SHA-256 checksum...\n'
if [ "$CHECKSUM_TOOL" = "shasum" ]; then
  (cd "$TMP_DIR" && shasum -a 256 -c "${ARCHIVE_NAME}.sha256") >/dev/null ||
    die "Checksum verification failed."
else
  (cd "$TMP_DIR" && sha256sum -c "${ARCHIVE_NAME}.sha256") >/dev/null ||
    die "Checksum verification failed."
fi

EXTRACT_DIR="${TMP_DIR}/extracted"
mkdir -p "$EXTRACT_DIR"
if ! ditto -x -k "${TMP_DIR}/${ARCHIVE_NAME}" "$EXTRACT_DIR"; then
  die "Could not extract ${ARCHIVE_NAME}."
fi
SOURCE_APP="${EXTRACT_DIR}/Cartapacio.app"
[ -d "$SOURCE_APP" ] || die "Release archive is missing Cartapacio.app."
for required in \
  "Contents/Info.plist" \
  "Contents/MacOS/Cartapacio" \
  "Contents/MacOS/cartapacio-mcp" \
  "Contents/Resources/app/out/main/index.js" \
  "Contents/Resources/app/out/main/mcp.js" \
  "Contents/Resources/LICENSE"; do
  [ -e "${SOURCE_APP}/${required}" ] || die "Release archive is missing ${required}."
done
[ -d "${SOURCE_APP}/Contents/Resources/locale" ] ||
  die "Release archive is missing Contents/Resources/locale."
if ! find "${SOURCE_APP}/Contents/Resources/locale" -type f -name 'cartapacio.*.json' -print -quit |
  grep -q .; then
  die "Release archive is missing shipped locale catalogs."
fi

printf 'Verifying code signature...\n'
if ! codesign --verify --deep --strict --verbose=2 "$SOURCE_APP" >/dev/null 2>&1; then
  die "Signature verification failed."
fi
printf 'Note: Cartapacio macOS builds are ad-hoc signed and not notarized.\n'
printf 'If macOS blocks the app, open System Settings > Privacy & Security > Open Anyway.\n'

mkdir -p "$PREFIX"
PREFIX=$(cd "$PREFIX" && pwd -P)
APP_PATH="${PREFIX}/Cartapacio.app"
BIN_DIR="${PREFIX}/bin"
MCP_PATH="${BIN_DIR}/cartapacio-mcp"

UPDATING=0
if [ -e "$APP_PATH" ] || [ -e "$MCP_PATH" ]; then
  UPDATING=1
  printf 'Updating Cartapacio in %s...\n' "$PREFIX"
else
  printf 'Installing Cartapacio in %s...\n' "$PREFIX"
fi
mkdir -p "$BIN_DIR"

STAGED_APP="${PREFIX}/.Cartapacio.app.$$"
rm -rf "$STAGED_APP"
if ! ditto "$SOURCE_APP" "$STAGED_APP"; then
  die "Could not stage Cartapacio.app."
fi
if [ -e "$APP_PATH" ]; then
  BACKUP_APP="${PREFIX}/.Cartapacio.app.old.$$"
  rm -rf "$BACKUP_APP"
  if ! mv "$APP_PATH" "$BACKUP_APP"; then
    die "Could not replace the existing Cartapacio.app."
  fi
fi
if ! mv "$STAGED_APP" "$APP_PATH"; then
  if [ -n "$BACKUP_APP" ] && [ -e "$BACKUP_APP" ]; then
    mv "$BACKUP_APP" "$APP_PATH" || true
    BACKUP_APP=""
  fi
  die "Could not install Cartapacio.app."
fi
STAGED_APP=""
if [ -n "$BACKUP_APP" ]; then
  rm -rf "$BACKUP_APP"
  BACKUP_APP=""
fi

TEMP_MCP="${BIN_DIR}/.cartapacio-mcp.$$"
escaped_app=$(printf '%s' "$APP_PATH" | sed "s/'/'\\\\''/g")
cat >"$TEMP_MCP" <<MCP
#!/usr/bin/env bash
set -euo pipefail
exec '${escaped_app}/Contents/MacOS/cartapacio-mcp' "\$@"
MCP
chmod 0755 "$TEMP_MCP"
mv -f "$TEMP_MCP" "$MCP_PATH"
TEMP_MCP=""

path_has_dir() {
  case ":${PATH:-}:" in
    *":$1:"*) return 0 ;;
    *) return 1 ;;
  esac
}

path_rc_file() {
  case "${SHELL:-}" in
    *zsh) printf '%s\n' "${HOME}/.zshrc" ;;
    *bash)
      if [ -f "${HOME}/.bash_profile" ]; then
        printf '%s\n' "${HOME}/.bash_profile"
      else
        printf '%s\n' "${HOME}/.bashrc"
      fi
      ;;
    *)
      if [ -f "${HOME}/.zshrc" ]; then
        printf '%s\n' "${HOME}/.zshrc"
      elif [ -f "${HOME}/.bash_profile" ]; then
        printf '%s\n' "${HOME}/.bash_profile"
      elif [ -f "${HOME}/.profile" ]; then
        printf '%s\n' "${HOME}/.profile"
      fi
      ;;
  esac
}

if path_has_dir "$BIN_DIR"; then
  :
elif [ "$MODIFY_PATH" -eq 0 ]; then
  printf '\nAdd %s to your PATH to run cartapacio-mcp from a terminal:\n  export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR"
else
  rc_file=$(path_rc_file)
  if [ -n "$rc_file" ]; then
    marker="# Added by the Cartapacio installer"
    touch "$rc_file"
    if ! grep -Fq "$marker" "$rc_file"; then
      {
        printf '\n%s\n' "$marker"
        printf 'case ":$PATH:" in\n  *":%s:"*) ;;\n  *) export PATH="%s:$PATH" ;;\nesac\n' "$BIN_DIR" "$BIN_DIR"
      } >>"$rc_file"
    fi
    printf 'Added %s to PATH in %s (open a new terminal to use it).\n' "$BIN_DIR" "$rc_file"
  else
    printf '\nAdd %s to your PATH to run cartapacio-mcp from a terminal:\n  export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR"
  fi
fi

if [ "$UPDATING" -eq 1 ]; then
  printf 'Cartapacio updated successfully.\n'
else
  printf 'Cartapacio installed successfully.\n'
fi
printf '  App:      %s\n' "$APP_PATH"
printf '  MCP CLI:  %s\n' "$MCP_PATH"
