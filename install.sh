#!/usr/bin/env bash
# Cartapacio one-line installer.
#
# Installs missing GTK 4/libadwaita runtime packages when needed, downloads a
# prebuilt Cartapacio release from GitHub, verifies its SHA-256 checksum, and
# installs or updates the binary, desktop entry, and icon under the user's XDG
# data directories.
#
# Usage:
#   wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash -s -- --version 0.1.0

set -euo pipefail

REPO="${CARTAPACIO_REPO:-knkillname/cartapacio}"
APP_ID="io.github.cartapacio.Cartapacio"
VERSION="${CARTAPACIO_VERSION:-}"
PREFIX="${HOME}/.local"
MODIFY_PATH=1
INSTALL_DEPS=1
RUNTIME_PACKAGES=(libgtk-4-1 libadwaita-1-0)
RUNTIME_LIBRARIES=(libgtk-4.so.1 libadwaita-1.so.0)
MANUAL_APT_COMMAND="sudo apt install ${RUNTIME_PACKAGES[*]}"

usage() {
  cat <<'EOF'
Install Cartapacio from a GitHub release.

Usage:
  install.sh [OPTIONS]

Options:
  --version VERSION     Install a specific release (for example 0.1.0 or v0.1.0)
  --prefix DIR          Install under DIR (default: $HOME/.local)
  --no-modify-path      Do not add DIR/bin to your shell rc file
  --no-install-deps     Do not install missing GTK/libadwaita packages automatically
  -h, --help            Show this help
EOF
}

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --version)
      [ "$#" -ge 2 ] || die "--version requires a value"
      VERSION=$2
      shift 2
      ;;
    --version=*)
      VERSION=${1#*=}
      shift
      ;;
    --prefix)
      [ "$#" -ge 2 ] || die "--prefix requires a value"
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
    --no-install-deps)
      INSTALL_DEPS=0
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      die "unknown option: $1 (run with --help for usage)"
      ;;
  esac
done

[ -n "$PREFIX" ] || die "--prefix must not be empty"
if [ -n "$VERSION" ]; then
  VERSION=${VERSION#v}
  [ -n "$VERSION" ] || die "--version must not be empty"
fi

case "$(uname -s)" in
  Linux) ;;
  *) die "Cartapacio only supports Linux (detected $(uname -s))." ;;
esac

case "$(uname -m)" in
  x86_64 | amd64) ARCH="x86_64" ;;
  aarch64 | arm64) ARCH="aarch64" ;;
  *) die "Unsupported CPU architecture: $(uname -m). Supported: x86_64, aarch64." ;;
esac

DOWNLOAD_TOOL=""
if command -v curl >/dev/null 2>&1; then
  DOWNLOAD_TOOL="curl"
elif command -v wget >/dev/null 2>&1; then
  DOWNLOAD_TOOL="wget"
else
  die "Either curl or wget is required to download Cartapacio."
fi

command -v tar >/dev/null 2>&1 || die "tar is required to extract Cartapacio."

CHECKSUM_TOOL=""
if command -v sha256sum >/dev/null 2>&1; then
  CHECKSUM_TOOL="sha256sum"
elif command -v shasum >/dev/null 2>&1; then
  CHECKSUM_TOOL="shasum"
else
  die "sha256sum or shasum is required to verify the download."
fi

missing_runtime_libraries() {
  command -v ldconfig >/dev/null 2>&1 || return 0
  local libraries
  libraries=$(ldconfig -p 2>/dev/null || true)
  local library
  # Use a here-string instead of a pipeline: under pipefail, grep -q exiting
  # early can make printf fail with SIGPIPE and falsely report a missing
  # library when ldconfig output is large.
  for library in "${RUNTIME_LIBRARIES[@]}"; do
    if ! grep -Fq -- "$library" <<<"$libraries"; then
      printf '%s\n' "$library"
    fi
  done
}

collect_missing_runtime_libraries() {
  local result_name=$1
  local -n result=$result_name
  result=()
  local library
  while IFS= read -r library; do
    [ -n "$library" ] && result+=("$library")
  done < <(missing_runtime_libraries)
}

fail_missing_dependencies() {
  printf 'Error: %s\n' "$1" >&2
  printf 'Install them on Ubuntu with: %s\n' "$MANUAL_APT_COMMAND" >&2
  exit 1
}

ensure_runtime_libraries() {
  local missing=()
  collect_missing_runtime_libraries missing
  [ "${#missing[@]}" -eq 0 ] && return 0

  if [ "$INSTALL_DEPS" -eq 0 ]; then
    fail_missing_dependencies "missing runtime libraries: ${missing[*]}"
  fi
  if ! command -v apt-get >/dev/null 2>&1; then
    fail_missing_dependencies "missing runtime libraries: ${missing[*]} (apt-get is required for automatic installation)"
  fi

  local apt_command=()
  if [ "$(id -u)" -eq 0 ]; then
    apt_command=(env DEBIAN_FRONTEND=noninteractive apt-get)
  else
    if ! command -v sudo >/dev/null 2>&1; then
      fail_missing_dependencies "missing runtime libraries: ${missing[*]} (sudo is required for automatic installation)"
    fi
    apt_command=(sudo env DEBIAN_FRONTEND=noninteractive apt-get)
  fi

  printf 'Installing missing runtime libraries: %s\n' "${missing[*]}"
  if ! "${apt_command[@]}" update ||
    ! "${apt_command[@]}" install -y --no-install-recommends "${RUNTIME_PACKAGES[@]}"; then
    fail_missing_dependencies "could not install runtime libraries: ${missing[*]}"
  fi

  collect_missing_runtime_libraries missing
  if [ "${#missing[@]}" -gt 0 ]; then
    fail_missing_dependencies "runtime libraries are still missing after installation: ${missing[*]}"
  fi
}
ensure_runtime_libraries

fetch() {
  local url=$1
  local destination=$2
  if [ "$DOWNLOAD_TOOL" = "curl" ]; then
    curl -fsSL --retry 3 -o "$destination" "$url"
  else
    wget -q -O "$destination" "$url"
  fi
}

if [ -n "${CARTAPACIO_DOWNLOAD_BASE:-}" ]; then
  BASE_URL=${CARTAPACIO_DOWNLOAD_BASE%/}
elif [ -n "$VERSION" ]; then
  BASE_URL="https://github.com/${REPO}/releases/download/v${VERSION}"
else
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
fi

ARCHIVE_NAME="cartapacio-linux-${ARCH}.tar.gz"
TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-install.XXXXXX")
TEMP_BINARY=""
TEMP_DESKTOP=""
TEMP_ICON=""
TEMP_LOCALE=""
TEMP_MO=""
cleanup() {
  rm -rf "$TMP_DIR"
  [ -z "$TEMP_BINARY" ] || rm -f "$TEMP_BINARY"
  [ -z "$TEMP_DESKTOP" ] || rm -f "$TEMP_DESKTOP"
  [ -z "$TEMP_ICON" ] || rm -f "$TEMP_ICON"
  [ -z "$TEMP_MO" ] || rm -f "$TEMP_MO"
  [ -z "$TEMP_LOCALE" ] || rm -rf "$TEMP_LOCALE"
}
trap cleanup EXIT

printf 'Downloading Cartapacio (%s)...\n' "${VERSION:-latest}"
if ! fetch "${BASE_URL}/${ARCHIVE_NAME}" "${TMP_DIR}/${ARCHIVE_NAME}"; then
  if [ -n "$VERSION" ]; then
    die "Could not download Cartapacio ${VERSION}. Check that the release exists."
  else
    die "Could not download the latest release. Check your connection or publish a release tag first."
  fi
fi

if ! fetch "${BASE_URL}/${ARCHIVE_NAME}.sha256" "${TMP_DIR}/${ARCHIVE_NAME}.sha256"; then
  die "Could not download the checksum for ${ARCHIVE_NAME}."
fi

printf 'Verifying SHA-256 checksum...\n'
if [ "$CHECKSUM_TOOL" = "sha256sum" ]; then
  (cd "$TMP_DIR" && sha256sum -c "${ARCHIVE_NAME}.sha256") >/dev/null || die "Checksum verification failed."
else
  (cd "$TMP_DIR" && shasum -a 256 -c "${ARCHIVE_NAME}.sha256") >/dev/null || die "Checksum verification failed."
fi

SOURCE_DIR="${TMP_DIR}/extracted"
mkdir -p "$SOURCE_DIR"
tar --no-same-owner -xzf "${TMP_DIR}/${ARCHIVE_NAME}" -C "$SOURCE_DIR" --strip-components=1

DESKTOP_NAME="${APP_ID}.desktop"
ICON_NAME="${APP_ID}.svg"
for required in cartapacio "$DESKTOP_NAME" "$ICON_NAME"; do
  [ -f "${SOURCE_DIR}/${required}" ] || die "Release archive is missing ${required}."
done

mkdir -p "$PREFIX"
PREFIX=$(cd "$PREFIX" && pwd -P)
BIN_DIR="${PREFIX}/bin"
APPLICATIONS_DIR="${PREFIX}/share/applications"
ICON_DIR="${PREFIX}/share/icons/hicolor/scalable/apps"
BINARY_PATH="${BIN_DIR}/cartapacio"
DESKTOP_PATH="${APPLICATIONS_DIR}/${DESKTOP_NAME}"
ICON_PATH="${ICON_DIR}/${ICON_NAME}"

# Always replace existing artifacts, even when the release version is unchanged,
# so rerunning the installer repairs damaged or partial installations.
UPDATING=0
if [ -e "$BINARY_PATH" ] || [ -e "$DESKTOP_PATH" ] || [ -e "$ICON_PATH" ]; then
  UPDATING=1
  printf 'Updating Cartapacio in %s...\n' "$PREFIX"
else
  printf 'Installing Cartapacio in %s...\n' "$PREFIX"
fi

mkdir -p "$BIN_DIR" "$APPLICATIONS_DIR" "$ICON_DIR"

TEMP_LOCALE=""
if [ -d "${SOURCE_DIR}/share/locale" ]; then
  TEMP_LOCALE="${PREFIX}/share/.cartapacio-locale.$$"
  rm -rf "$TEMP_LOCALE"
  mkdir -p "$TEMP_LOCALE"
  while IFS= read -r -d '' mo_file; do
    relative_mo=${mo_file#"${SOURCE_DIR}/share/locale/"}
    locale_name=${relative_mo%%/LC_MESSAGES/*}
    mkdir -p "${TEMP_LOCALE}/${locale_name}/LC_MESSAGES"
    install -m 0644 "$mo_file" "${TEMP_LOCALE}/${locale_name}/LC_MESSAGES/cartapacio.mo"
  done < <(find "${SOURCE_DIR}/share/locale" -type f -name cartapacio.mo -print0 2>/dev/null)
fi

TEMP_BINARY="${BIN_DIR}/.cartapacio.$$"
install -m 0755 "${SOURCE_DIR}/cartapacio" "$TEMP_BINARY"
mv -f "$TEMP_BINARY" "$BINARY_PATH"
TEMP_BINARY=""

desktop_exec=$BINARY_PATH
desktop_exec=${desktop_exec//\\/\\\\}
desktop_exec=${desktop_exec//\"/\\\"}
desktop_exec=${desktop_exec//\$/\\\$}
desktop_exec=${desktop_exec//\`/\\\`}

TEMP_DESKTOP="${APPLICATIONS_DIR}/.${DESKTOP_NAME}.$$"
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    Exec=*) printf 'Exec="%s"\n' "$desktop_exec" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "${SOURCE_DIR}/${DESKTOP_NAME}" >"$TEMP_DESKTOP"
chmod 0644 "$TEMP_DESKTOP"
mv -f "$TEMP_DESKTOP" "$DESKTOP_PATH"
TEMP_DESKTOP=""

TEMP_ICON="${ICON_DIR}/.${ICON_NAME}.$$"
install -m 0644 "${SOURCE_DIR}/${ICON_NAME}" "$TEMP_ICON"
mv -f "$TEMP_ICON" "$ICON_PATH"
TEMP_ICON=""

if [ -n "$TEMP_LOCALE" ]; then
  if [ -d "${PREFIX}/share/locale" ]; then
    while IFS= read -r -d '' existing_mo; do
      relative_existing=${existing_mo#"${PREFIX}/share/locale/"}
      if [ ! -f "${TEMP_LOCALE}/${relative_existing}" ]; then
        rm -f "$existing_mo"
      fi
    done < <(find "${PREFIX}/share/locale" -type f -name cartapacio.mo -print0 2>/dev/null)
  fi
  while IFS= read -r -d '' mo_file; do
    relative_mo=${mo_file#"${TEMP_LOCALE}/"}
    destination_mo="${PREFIX}/share/locale/${relative_mo}"
    mkdir -p "$(dirname "$destination_mo")"
    TEMP_MO="${destination_mo}.$$"
    install -m 0644 "$mo_file" "$TEMP_MO"
    mv -f "$TEMP_MO" "$destination_mo"
    TEMP_MO=""
  done < <(find "$TEMP_LOCALE" -type f -name cartapacio.mo -print0 2>/dev/null)
  rm -rf "$TEMP_LOCALE"
  TEMP_LOCALE=""
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPLICATIONS_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t "${PREFIX}/share/icons/hicolor" >/dev/null 2>&1 || true
fi

path_has_dir() {
  case ":${PATH:-}:" in
    *":$1:"*) return 0 ;;
    *) return 1 ;;
  esac
}

path_rc_file() {
  case "${SHELL:-}" in
    *zsh) printf '%s\n' "${HOME}/.zshrc" ;;
    *bash) printf '%s\n' "${HOME}/.bashrc" ;;
    *)
      if [ -f "${HOME}/.bashrc" ]; then
        printf '%s\n' "${HOME}/.bashrc"
      elif [ -f "${HOME}/.profile" ]; then
        printf '%s\n' "${HOME}/.profile"
      fi
      ;;
  esac
}

if path_has_dir "$BIN_DIR"; then
  :
elif [ "$MODIFY_PATH" -eq 0 ]; then
  printf '\nAdd %s to your PATH to run cartapacio from a terminal:\n  export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR"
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
    printf '\nAdd %s to your PATH to run cartapacio from a terminal:\n  export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR"
  fi
fi

if [ "$UPDATING" -eq 1 ]; then
  printf 'Cartapacio updated successfully.\n'
else
  printf 'Cartapacio installed successfully.\n'
fi
printf '  Binary:   %s\n' "$BINARY_PATH"
printf '  Launcher: %s\n' "$DESKTOP_PATH"
printf 'Open Cartapacio from the application grid or run: %s\n' "$BINARY_PATH"
