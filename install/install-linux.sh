#!/usr/bin/env bash
# Cartapacio one-line installer.
#
# Downloads a prebuilt Cartapacio release from GitHub, verifies its SHA-256
# checksum, and installs or updates the app bundle, launchers, desktop entry,
# icon, and locale catalogs under the user's XDG data directories.
#
# Usage:
#   wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash -s -- --version 0.1.0

set -euo pipefail

REPO="${CARTAPACIO_REPO:-knkillname/cartapacio}"
APP_ID="io.github.cartapacio.Cartapacio"
VERSION="${CARTAPACIO_VERSION:-}"
DEV=0
PREFIX="${HOME}/.local"
MODIFY_PATH=1
SHOW_HELP=0
TEXT_DOMAIN="cartapacio"
LOCALIZATION_ENABLED=0
LOCALIZATION_LOCALE=""
LOCALIZATION_LC_ALL=""
DOWNLOAD_TOOL=""
TMP_DIR=""
TEMP_BINARY=""
TEMP_MCP_BINARY=""
TEMP_DESKTOP=""
TEMP_ICON=""
TEMP_LOCALE=""
TEMP_MO=""
TEMP_APP=""
BACKUP_APP=""

translate() {
  if [ "$LOCALIZATION_ENABLED" -eq 1 ] && command -v gettext >/dev/null 2>&1; then
    if [ -n "$LOCALIZATION_LC_ALL" ]; then
      LC_ALL="$LOCALIZATION_LC_ALL" LANGUAGE="$LOCALIZATION_LOCALE" \
        gettext --domain="$TEXT_DOMAIN" -- "$1" 2>/dev/null || printf '%s' "$1"
    else
      LANGUAGE="$LOCALIZATION_LOCALE" \
        gettext --domain="$TEXT_DOMAIN" -- "$1" 2>/dev/null || printf '%s' "$1"
    fi
  else
    printf '%s' "$1"
  fi
}

translate_format() {
  local template=$1
  shift
  local translated
  translated=$(translate "$template")
  local index=1 argument
  for argument in "$@"; do
    translated=${translated//"%${index}\$s"/"$argument"}
    translated=${translated//"%${index}\$d"/"$argument"}
    index=$((index + 1))
  done
  printf '%s' "$translated"
}

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

usage() {
  printf '%s\n' "$(translate 'Install Cartapacio from a GitHub release.

Usage:
  install-linux.sh [OPTIONS]

Options:
  --version VERSION     Install a specific release (for example 0.1.0 or v0.1.0)
  --prefix DIR          Install under DIR (default: $HOME/.local)
  --no-modify-path      Do not add DIR/bin to your shell rc file
  -h, --help            Show this help')"
  printf '%s\n' "$(translate '  --dev                 Install the latest development build from main (unstable; use at your own risk)')"
}

select_download_tool() {
  DOWNLOAD_TOOL=""
  if command -v curl >/dev/null 2>&1; then
    DOWNLOAD_TOOL="curl"
  elif command -v wget >/dev/null 2>&1; then
    DOWNLOAD_TOOL="wget"
  fi
}

write_apparmor_profile() {
  local destination=$1
  local binary=$2
  local escaped=$binary
  escaped=${escaped//\\/\\\\}
  escaped=${escaped//\"/\\\"}
  cat >"$destination" <<PROFILE
abi <abi/4.0>,
include <tunables/global>

profile ${APP_ID}-user "${escaped}" flags=(unconfined) {
  userns,
  include <abstractions/base>
}
PROFILE
}

warn_sandbox_profile_failure() {
  printf '%s\n' "$(translate 'Warning: Could not install the AppArmor sandbox profile. Cartapacio may fail to start from the application grid; rerun this installer from a terminal or install the Debian package.')" >&2
}

install_sandbox_profile() {
  [ "${CARTAPACIO_SKIP_SANDBOX_PROFILE:-0}" = "1" ] && return 0
  local restrict_file="${CARTAPACIO_APPARMOR_RESTRICT_FILE:-/proc/sys/kernel/apparmor_restrict_unprivileged_userns}"
  [ -r "$restrict_file" ] || return 0
  [ "$(cat "$restrict_file" 2>/dev/null || true)" = "1" ] || return 0

  local parser="${CARTAPACIO_APPARMOR_PARSER:-}"
  if [ -z "$parser" ]; then
    if command -v apparmor_parser >/dev/null 2>&1; then
      parser=$(command -v apparmor_parser)
    elif [ -x /usr/sbin/apparmor_parser ]; then
      parser=/usr/sbin/apparmor_parser
    elif [ -x /sbin/apparmor_parser ]; then
      parser=/sbin/apparmor_parser
    else
      return 0
    fi
  fi

  local profile_dir="${CARTAPACIO_APPARMOR_PROFILE_DIR:-/etc/apparmor.d}"
  local profile_path="${profile_dir}/${APP_ID}-user"
  local temp_profile="${TMP_DIR}/apparmor-profile"
  write_apparmor_profile "$temp_profile" "${APP_DIR}/cartapacio"
  if [ -r "$profile_path" ] &&
    [ "$(cat "$profile_path" 2>/dev/null || true)" = "$(cat "$temp_profile")" ]; then
    return 0
  fi

  local sudo_cmd="${CARTAPACIO_SUDO:-}"
  if [ "$EUID" -ne 0 ]; then
    if [ -z "$sudo_cmd" ]; then
      if [ ! -t 1 ] || ! { : </dev/tty; } 2>/dev/null; then
        return 0
      fi
      if ! command -v sudo >/dev/null 2>&1; then
        warn_sandbox_profile_failure
        return 0
      fi
      sudo_cmd=sudo
    fi
    printf '%s\n' "$(translate 'Ubuntu restricts the Electron sandbox. Installing the AppArmor profile requires administrator permission.')"
    if ! "$sudo_cmd" install -m 0644 "$temp_profile" "$profile_path" >/dev/null 2>&1 ||
      ! "$sudo_cmd" "$parser" -r "$profile_path" >/dev/null 2>&1; then
      warn_sandbox_profile_failure
    fi
    return 0
  fi

  if ! install -m 0644 "$temp_profile" "$profile_path" >/dev/null 2>&1 ||
    ! "$parser" -r "$profile_path" >/dev/null 2>&1; then
    warn_sandbox_profile_failure
  fi
}

reset_base_url() {
  if [ -n "${CARTAPACIO_DOWNLOAD_BASE:-}" ]; then
    BASE_URL=${CARTAPACIO_DOWNLOAD_BASE%/}
  elif [ "$DEV" -eq 1 ]; then
    BASE_URL="https://github.com/${REPO}/releases/download/dev"
  elif [ -n "$VERSION" ]; then
    BASE_URL="https://github.com/${REPO}/releases/download/v${VERSION#v}"
  else
    BASE_URL="https://github.com/${REPO}/releases/latest/download"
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

fetch_catalog() {
  local url=$1
  local destination=$2
  if [ "$DOWNLOAD_TOOL" = "curl" ]; then
    curl -fsSL --max-time 15 -o "$destination" "$url" >/dev/null 2>&1
  else
    wget -q -T 15 -O "$destination" "$url" >/dev/null 2>&1
  fi
}

probe_localization() {
  local locale_root=$1
  local candidate=$2
  local lc_all=$3
  local probe
  if [ -n "$lc_all" ]; then
    probe=$(LC_ALL="$lc_all" LANGUAGE="$candidate" TEXTDOMAINDIR="$locale_root" \
      gettext --domain="$TEXT_DOMAIN" -- "Open Notebook" 2>/dev/null) || return 1
  else
    probe=$(LANGUAGE="$candidate" TEXTDOMAINDIR="$locale_root" \
      gettext --domain="$TEXT_DOMAIN" -- "Open Notebook" 2>/dev/null) || return 1
  fi
  [ "$probe" != "Open Notebook" ]
}

fallback_gettext_locale() {
  command -v locale >/dev/null 2>&1 || return 0
  local available
  while IFS= read -r available; do
    [ -n "$available" ] || continue
    case "${available,,}" in
      c | posix | c.*) continue ;;
    esac
    printf '%s\n' "$available"
    return 0
  done < <(locale -a 2>/dev/null || true)
}

bootstrap_localization() {
  LOCALIZATION_ENABLED=0
  LOCALIZATION_LOCALE=""
  LOCALIZATION_LC_ALL=""
  [ -n "${BASE_URL:-}" ] || return 0
  [ -n "${DOWNLOAD_TOOL:-}" ] || return 0
  command -v gettext >/dev/null 2>&1 || return 0
  local fallback_lc_all
  fallback_lc_all=$(fallback_gettext_locale)

  local raw_candidates=()
  local part
  if [ -n "${LANGUAGE:-}" ]; then
    while IFS= read -r part; do
      [ -n "$part" ] && raw_candidates+=("$part")
    done < <(printf '%s\n' "$LANGUAGE" | tr ':' '\n')
  fi
  local variable
  for variable in LC_ALL LC_MESSAGES LANG; do
    if [ -n "${!variable:-}" ]; then
      raw_candidates+=("${!variable}")
    fi
  done

  local tried=()
  local raw
  for raw in "${raw_candidates[@]}"; do
    local locale=${raw%%.*}
    locale=${locale%%@*}
    locale=${locale//-/_}
    case "$locale" in
      "" | C | POSIX | en | en_*) continue ;;
      *[!A-Za-z0-9_]*) continue ;;
    esac
    local candidates=("$locale")
    local base=${locale%%_*}
    if [ "$base" != "$locale" ]; then
      candidates+=("$base")
    fi
    local candidate
    for candidate in "${candidates[@]}"; do
      case " ${tried[*]} " in
        *" $candidate "*) continue ;;
      esac
      tried+=("$candidate")
      local locale_root="${TMP_DIR}/locale"
      local catalog_dir="${locale_root}/${candidate}/LC_MESSAGES"
      local download="${TMP_DIR}/${TEXT_DOMAIN}-locale-${candidate}.mo"
      mkdir -p "$catalog_dir" || continue
      if ! fetch_catalog "${BASE_URL}/cartapacio-locale-${candidate}.mo" "$download"; then
        rm -rf "${locale_root:?}/${candidate}"
        continue
      fi
      if ! mv "$download" "${catalog_dir}/${TEXT_DOMAIN}.mo" 2>/dev/null; then
        rm -rf "${locale_root:?}/${candidate}"
        continue
      fi
      if probe_localization "$locale_root" "$candidate" ""; then
        LOCALIZATION_LOCALE="$candidate"
      elif [ -n "$fallback_lc_all" ] &&
        probe_localization "$locale_root" "$candidate" "$fallback_lc_all"; then
        LOCALIZATION_LOCALE="$candidate"
        LOCALIZATION_LC_ALL="$fallback_lc_all"
      else
        rm -rf "${locale_root:?}/${candidate}"
        continue
      fi
      export TEXTDOMAINDIR="$locale_root"
      LOCALIZATION_ENABLED=1
      return 0
    done
  done
  return 0
}

select_download_tool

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

reset_base_url
TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/cartapacio-install.XXXXXX")
cleanup() {
  rm -rf "$TMP_DIR"
  [ -z "$TEMP_BINARY" ] || rm -f "$TEMP_BINARY"
  [ -z "$TEMP_MCP_BINARY" ] || rm -f "$TEMP_MCP_BINARY"
  [ -z "$TEMP_DESKTOP" ] || rm -f "$TEMP_DESKTOP"
  [ -z "$TEMP_ICON" ] || rm -f "$TEMP_ICON"
  [ -z "$TEMP_MO" ] || rm -f "$TEMP_MO"
  [ -z "$TEMP_LOCALE" ] || rm -rf "$TEMP_LOCALE"
  [ -z "$TEMP_APP" ] || rm -rf "$TEMP_APP"
}
trap cleanup EXIT

bootstrap_localization

case "$OPTION_ERROR" in
  version-requires-value)
    die "$(translate "Error: --version requires a value")"
    ;;
  prefix-requires-value)
    die "$(translate "Error: --prefix requires a value")"
    ;;
  unknown-option)
    die "$(translate_format "Error: unknown option: %1\$s (run with --help for usage)" "$OPTION_ARGUMENT")"
    ;;
esac

if [ "$SHOW_HELP" -eq 1 ]; then
  usage
  exit 0
fi

[ -n "$PREFIX" ] || die "$(translate "Error: --prefix must not be empty")"
if [ "$DEV" -eq 1 ] && [ -n "$VERSION" ]; then
  die "$(translate "Error: --dev cannot be combined with --version")"
fi
if [ -n "$VERSION" ]; then
  VERSION=${VERSION#v}
  [ -n "$VERSION" ] || die "$(translate "Error: --version must not be empty")"
fi

case "$(uname -s)" in
  Linux) ;;
  *) die "$(translate_format "Error: Cartapacio only supports Linux (detected %1\$s)." "$(uname -s)")" ;;
esac

case "$(uname -m)" in
  x86_64 | amd64) ARCH="x86_64" ;;
  aarch64 | arm64) ARCH="aarch64" ;;
  *)
    die "$(translate_format "Error: Unsupported CPU architecture: %1\$s. Supported: x86_64, aarch64." "$(uname -m)")"
    ;;
esac

if [ -z "$DOWNLOAD_TOOL" ]; then
  die "$(translate "Error: Either curl or wget is required to download Cartapacio.")"
fi

command -v tar >/dev/null 2>&1 || die "$(translate "Error: tar is required to extract Cartapacio.")"

CHECKSUM_TOOL=""
if command -v sha256sum >/dev/null 2>&1; then
  CHECKSUM_TOOL="sha256sum"
elif command -v shasum >/dev/null 2>&1; then
  CHECKSUM_TOOL="shasum"
else
  die "$(translate "Error: sha256sum or shasum is required to verify the download.")"
fi

ARCHIVE_NAME="cartapacio-linux-${ARCH}.tar.gz"

if [ "$DEV" -eq 1 ]; then
  printf '%s\n' "$(translate "Warning: development builds come from the latest main branch, may be unstable or lose data, and are used at your own risk.")" >&2
fi
printf '%s\n' "$(translate_format "Downloading Cartapacio (%1\$s)..." "$([ "$DEV" -eq 1 ] && printf dev || printf '%s' "${VERSION:-latest}")")"
if ! fetch "${BASE_URL}/${ARCHIVE_NAME}" "${TMP_DIR}/${ARCHIVE_NAME}"; then
  if [ "$DEV" -eq 1 ]; then
    die "$(translate "Error: Could not download the latest development build from the dev prerelease.")"
  elif [ -n "$VERSION" ]; then
    die "$(translate_format "Error: Could not download Cartapacio %1\$s. Check that the release exists." "$VERSION")"
  else
    die "$(translate "Error: Could not download the latest release. Check your connection or publish a release tag first.")"
  fi
fi

if ! fetch "${BASE_URL}/${ARCHIVE_NAME}.sha256" "${TMP_DIR}/${ARCHIVE_NAME}.sha256"; then
  die "$(translate_format "Error: Could not download the checksum for %1\$s." "$ARCHIVE_NAME")"
fi

printf '%s\n' "$(translate "Verifying SHA-256 checksum...")"
if [ "$CHECKSUM_TOOL" = "sha256sum" ]; then
  (cd "$TMP_DIR" && sha256sum -c "${ARCHIVE_NAME}.sha256") >/dev/null ||
    die "$(translate "Error: Checksum verification failed.")"
else
  (cd "$TMP_DIR" && shasum -a 256 -c "${ARCHIVE_NAME}.sha256") >/dev/null ||
    die "$(translate "Error: Checksum verification failed.")"
fi

SOURCE_DIR="${TMP_DIR}/extracted"
mkdir -p "$SOURCE_DIR"
tar --no-same-owner -xzf "${TMP_DIR}/${ARCHIVE_NAME}" -C "$SOURCE_DIR" --strip-components=1

DESKTOP_NAME="${APP_ID}.desktop"
ICON_NAME="${APP_ID}.svg"
for required in cartapacio cartapacio-mcp "$DESKTOP_NAME" "$ICON_NAME"; do
  [ -f "${SOURCE_DIR}/${required}" ] ||
    die "$(translate_format "Error: Release archive is missing %1\$s." "$required")"
done
[ -d "${SOURCE_DIR}/lib/cartapacio" ] ||
  die "$(translate_format "Error: Release archive is missing %1\$s." "lib/cartapacio")"

mkdir -p "$PREFIX"
PREFIX=$(cd "$PREFIX" && pwd -P)
BIN_DIR="${PREFIX}/bin"
APPLICATIONS_DIR="${PREFIX}/share/applications"
ICON_DIR="${PREFIX}/share/icons/hicolor/scalable/apps"
BINARY_PATH="${BIN_DIR}/cartapacio"
MCP_BINARY_PATH="${BIN_DIR}/cartapacio-mcp"
DESKTOP_PATH="${APPLICATIONS_DIR}/${DESKTOP_NAME}"
ICON_PATH="${ICON_DIR}/${ICON_NAME}"
LIB_DIR="${PREFIX}/lib"
APP_DIR="${LIB_DIR}/cartapacio"

# Always replace existing artifacts, even when the release version is unchanged,
# so rerunning the installer repairs damaged or partial installations.
UPDATING=0
if [ -e "$BINARY_PATH" ] || [ -e "$MCP_BINARY_PATH" ] || [ -e "$DESKTOP_PATH" ] || [ -e "$ICON_PATH" ] || [ -e "$APP_DIR" ]; then
  UPDATING=1
  printf '%s\n' "$(translate_format "Updating Cartapacio in %1\$s..." "$PREFIX")"
else
  printf '%s\n' "$(translate_format "Installing Cartapacio in %1\$s..." "$PREFIX")"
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

mkdir -p "$LIB_DIR"
TEMP_APP="${LIB_DIR}/.cartapacio-app.$$"
rm -rf "$TEMP_APP"
mkdir -p "$TEMP_APP"
cp -a "${SOURCE_DIR}/lib/cartapacio/." "$TEMP_APP/"
if [ -e "$APP_DIR" ]; then
  BACKUP_APP="${LIB_DIR}/.cartapacio-old.$$"
  rm -rf "$BACKUP_APP"
  mv "$APP_DIR" "$BACKUP_APP"
fi
if ! mv "$TEMP_APP" "$APP_DIR"; then
  if [ -n "$BACKUP_APP" ] && [ -e "$BACKUP_APP" ]; then
    mv "$BACKUP_APP" "$APP_DIR" || true
  fi
  die "$(translate "Error: Could not install the Cartapacio application bundle.")"
fi
TEMP_APP=""
if [ -n "$BACKUP_APP" ]; then
  rm -rf "$BACKUP_APP"
  BACKUP_APP=""
fi

TEMP_BINARY="${BIN_DIR}/.cartapacio.$$"
install -m 0755 "${SOURCE_DIR}/cartapacio" "$TEMP_BINARY"
mv -f "$TEMP_BINARY" "$BINARY_PATH"
TEMP_BINARY=""

TEMP_MCP_BINARY="${BIN_DIR}/.cartapacio-mcp.$$"
install -m 0755 "${SOURCE_DIR}/cartapacio-mcp" "$TEMP_MCP_BINARY"
mv -f "$TEMP_MCP_BINARY" "$MCP_BINARY_PATH"
TEMP_MCP_BINARY=""

desktop_exec=$BINARY_PATH
desktop_exec=${desktop_exec//\\/\\\\}
desktop_exec=${desktop_exec//\"/\\\"}
desktop_exec=${desktop_exec//\$/\\\$}
desktop_exec=${desktop_exec//\`/\\\`}

TEMP_DESKTOP="${APPLICATIONS_DIR}/.${DESKTOP_NAME}.$$"
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    Exec=*)
      exec_args=${line#Exec=cartapacio}
      printf 'Exec="%s"%s\n' "$desktop_exec" "$exec_args"
      ;;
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

install_sandbox_profile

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
  printf '%s\n' "$(translate_format "
Add %1\$s to your PATH to run cartapacio from a terminal:
  export PATH=\"%1\$s:\$PATH\"" "$BIN_DIR")"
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
    printf '%s\n' "$(translate_format "Added %1\$s to PATH in %2\$s (open a new terminal to use it)." "$BIN_DIR" "$rc_file")"
  else
    printf '%s\n' "$(translate_format "
Add %1\$s to your PATH to run cartapacio from a terminal:
  export PATH=\"%1\$s:\$PATH\"" "$BIN_DIR")"
  fi
fi

if [ "$UPDATING" -eq 1 ]; then
  printf '%s\n' "$(translate "Cartapacio updated successfully.")"
else
  printf '%s\n' "$(translate "Cartapacio installed successfully.")"
fi
printf '%s\n' "$(translate_format "  Binary:   %1\$s" "$BINARY_PATH")"
printf '%s\n' "$(translate_format "  Launcher: %1\$s" "$DESKTOP_PATH")"
printf '%s\n' "$(translate_format "Open Cartapacio from the application grid or run: %1\$s" "$BINARY_PATH")"
