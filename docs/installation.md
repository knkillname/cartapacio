---
mime: application/x-cartapacio-note
title: Installation
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-30T20:00:00+00:00
tags:
  - documentation
  - installation
---

# Installation

Cartapacio is a calm, personal desktop wiki for local Markdown pages, targeting Ubuntu 26.04 with Electron 45, Vue 3, and TypeScript and offering a direct-download macOS build. You can install a published release with one command on Linux or macOS, download a package archive, or build and run it from source.

## Install a release

### Install a Debian package

Every release publishes native Ubuntu 26.04 packages for `amd64` and `arm64`. Download the package matching your architecture (for example `cartapacio_<version>_amd64.deb` or `cartapacio_<version>_arm64.deb`) and install it with `apt`:

```bash
sudo apt install ./cartapacio_<version>_amd64.deb
```

`apt` resolves the package's runtime dependencies from Ubuntu repositories (GTK 3 plus the Electron runtime libraries NSS, ALSA, GBM, X11/XTest, XSS, and AT-SPI); use the `arm64` package on `aarch64` machines. The package installs `/usr/bin/cartapacio` and `/usr/bin/cartapacio-mcp`, the Electron application bundle under `/usr/lib/cartapacio/`, the localized desktop entry with its `%f` folder argument, the scalable icon, compiled translation catalogs under `/usr/share/locale/`, an AppArmor profile for the user-namespace sandbox, and license/copyright documentation under `/usr/share/doc/cartapacio/`. The `nodejs` dependency is used by the optional MCP CLI; the desktop app remains usable without Node.js. The package maintainer script also marks the bundled `chrome-sandbox` helper setuid as a fallback when needed.

To upgrade, install a newer `.deb` over the existing package with the same `sudo apt install ./cartapacio_<newer-version>_<arch>.deb` command. To remove Cartapacio, run `sudo apt remove cartapacio`; removal preserves your notebooks, preferences, window/recent state, and Trash outside the package. The one-line user-local installer below remains available as an alternative.

### Install an RPM package

Every release also publishes Fedora-compatible RPM packages for `x86_64` and `aarch64`: `cartapacio-<version>-1.x86_64.rpm` and `cartapacio-<version>-1.aarch64.rpm`, with matching `.sha256` files, directly on GitHub Releases. There is no third-party DNF/Zypper repository or official store listing. Download the RPM and checksum, verify the checksum, and install the local file with your RPM-based distribution's package manager:

```bash
sha256sum -c cartapacio-<version>-1.x86_64.rpm.sha256
sudo dnf install ./cartapacio-<version>-1.x86_64.rpm
```

Use the `aarch64` RPM on `aarch64` machines. The RPM installs `/usr/bin/cartapacio`, `/usr/bin/cartapacio-mcp`, the Electron app bundle under `/usr/lib64/cartapacio/`, the localized desktop entry, scalable icon, compiled locale catalogs under `/usr/share/locale/`, and `LICENSE`; RPM derives the Electron runtime library dependencies from the bundled binary and declares `nodejs` for `cartapacio-mcp`. The `%post` script marks `/usr/lib64/cartapacio/chrome-sandbox` setuid as a fallback when needed. The RPM does not install Debian `md5sums` or the Debian AppArmor profile.

To upgrade or reinstall, download the newer RPM and checksum and run `sudo dnf upgrade ./cartapacio-<newer-version>-1.<arch>.rpm` (or `sudo dnf reinstall ./cartapacio-<version>-1.<arch>.rpm` for the same version). Remove it with `sudo dnf remove cartapacio`; removal preserves notebooks, preferences, state, and Trash outside the package. The package is validated in Fedora 43 in CI; on Ubuntu 26.04 you can build and inspect the RPM structurally with `rpmbuild`/`rpm` tools, while the real install/launch/uninstall check runs in the Fedora CI container.

### Install on macOS with the one-line installer

Direct GitHub Releases are the only macOS distribution channel: there is no Mac App Store listing, DMG, or packaged installer. On macOS, install the latest release with one bash command:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash
```

Or with `wget`:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash
```

The script detects `arm64` or `x64` (`x86_64`), resolves the latest release tag, downloads `Cartapacio-<version>-arm64.zip` or `Cartapacio-<version>-x64.zip` with its `.sha256` checksum from GitHub Releases, and verifies the SHA-256 checksum and ad-hoc app code signature before touching an existing installation. Cartapacio personal-project releases are ad-hoc signed and not notarized, so macOS may warn that the developer cannot be verified; if the app is blocked, open **System Settings → Privacy & Security → Open Anyway**, right-click the app and choose **Open**, or run `xattr -dr com.apple.quarantine ~/Applications/Cartapacio.app`. The installer prints the same guidance. It installs `Cartapacio.app` and the `cartapacio-mcp` launcher under `--prefix`, defaulting to `~/Applications` (`~/Applications/Cartapacio.app` and `~/Applications/bin/cartapacio-mcp`), and adds that `bin` directory to your zsh or bash shell configuration when needed. The MCP launcher requires Node.js 22 or newer on `PATH`; desktop installation does not require Node.js.

Pass options after `bash -s --`:

```bash
# Install a specific release tag
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash -s -- --version 1.0.0

# Install under a custom prefix without changing shell configuration
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash -s -- --prefix "$HOME/apps/cartapacio" --no-modify-path
```

Supported options are `--version VERSION`, `--prefix DIR`, and `--no-modify-path`. Rerunning the command updates or reinstalls the same or a newer version and repairs a damaged or incomplete app atomically; notebooks, preferences, window state, and Trash live under `~/Library/Application Support/cartapacio` (or your notebook folders) outside the application bundle and are preserved. A failed download, checksum, code-signature, or archive validation exits non-zero before replacing the existing app or launcher. Official tag releases are ad-hoc signed and not notarized; no Developer ID or notarization credentials are required, and the ZIP checksum plus ad-hoc signature are verified before publication.

### Install the latest development build (at your own risk)

The default installers always install the latest stable GitHub release. If you explicitly want the latest development build from the `main` branch, pass `--dev` on Linux or macOS and `-Dev` on Windows:

```bash
# Linux
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash -s -- --dev
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash -s -- --dev

# macOS
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-macos.sh | bash -s -- --dev
```

```powershell
# Windows
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1))) -Dev
```

Development builds are published automatically from `main` to a rolling GitHub prerelease tagged `dev` and use the assets `cartapacio-linux-<arch>.tar.gz`, `Cartapacio-dev-<arch>.zip`, and `Cartapacio-dev-win32-x64.zip`. They receive the same SHA-256 checksum, signature, archive-layout, and atomic-install checks as stable builds, but their content may be unstable, incomplete, or lose data. They are provided for testing only, are not auto-updates or release candidates, and are installed entirely at your own risk. Do not combine `--dev` / `-Dev` with a pinned `--version` / `-Version` option. Stable users should continue using the default installer commands above.

### Install on Windows with the one-line installer

Direct GitHub Releases are the only Windows distribution channel: there is no Microsoft Store listing, MSIX, or NSIS installer. On Windows x64, install the latest release from PowerShell with one command:

```powershell
irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1 | iex
```

The installer resolves the latest release tag (or uses `CARTAPACIO_VERSION`), downloads `Cartapacio-<version>-win32-x64.zip` and its `.sha256` checksum from GitHub Releases, verifies the SHA-256 hash and archive layout, prints a notice that Windows builds are unsigned, and installs under `%LOCALAPPDATA%\Programs\Cartapacio` or a custom `-InstallDir` without administrator privileges. It creates a Start Menu shortcut, an optional Desktop shortcut with `-DesktopShortcut`, and a per-user Explorer folder context menu (`HKCU:\Software\Classes\Directory\shell\Cartapacio`) that passes the selected folder as `"%1"` to the same validated workspace flow as a command-line launch. The optional MCP launcher `cartapacio-mcp.cmd` requires Node.js 22 or newer on `PATH`; desktop installation does not require Node.js.

Pass parameters through `-InstallDir`, `-Version`, `-DesktopShortcut`, and `-Uninstall` (or set `CARTAPACIO_VERSION` / `CARTAPACIO_INSTALL_DIR` before piping to `iex`):

```powershell
# Install a specific release tag or use a custom directory
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1))) -Version 1.0.0 -InstallDir "$env:LOCALAPPDATA\Programs\Cartapacio" -DesktopShortcut

# Remove application files, shortcuts, and the per-user context-menu entry only
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1))) -Uninstall
```

Rerunning the installer updates or reinstalls the same or a newer version and repairs damaged or incomplete application files atomically; notebooks, preferences under `%APPDATA%\cartapacio`, window state, and Trash live outside the installation directory and are preserved. A failed download, checksum, archive extraction, or replacement exits non-zero before replacing the existing installation, leaving the previous installation usable. Official tag releases are unsigned; no Authenticode certificate or signing secrets are required. Windows may show an unknown-publisher or SmartScreen warning, so choose **More info → Run anyway** if prompted. Pull-request and main-branch CI upload unsigned `windows-dry-run-x64` artifacts for inspection only.

### Install on Linux with the one-line installer

Install the latest Cartapacio release on Ubuntu 26.04 with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash
```

Or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash
```

The installer detects `x86_64` or `aarch64`, downloads the matching `cartapacio-linux-<arch>.tar.gz` archive and its SHA-256 checksum from the latest GitHub release, verifies the archive, and installs the launchers under `~/.local/bin/cartapacio` and `~/.local/bin/cartapacio-mcp`, the Electron application bundle under `~/.local/lib/cartapacio/`, the generated localized desktop launcher and icon in the user's XDG data directories, and compiled translation catalogs under `~/.local/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`. The installed launcher resolves the app bundle and exports `CARTAPACIO_LOCALEDIR` for the installed locale directory. It adds `~/.local/bin` to your shell configuration when needed. The installed desktop entry preserves `Exec="<installed-binary>" %f` and `MimeType=inode/directory;`, so opening a notebook folder from the file manager or desktop launcher passes that folder to the same path-opening flow as running `cartapacio /path/to/notebook` in a terminal; forwarding to an already running window uses Electron's single-instance lock and `second-instance` forwarding.

On Ubuntu systems that restrict unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns=1`), the installer generates a per-user AppArmor profile for `<prefix>/lib/cartapacio/cartapacio` and prompts for administrator permission through `sudo` to install and reload `/etc/apparmor.d/io.github.cartapacio.Cartapacio-user`; this allows Electron's sandbox to start Cartapacio from the desktop application grid. An already matching profile is reused without asking again. Non-interactive installs skip the prompt, and if the profile cannot be installed the installer keeps the app files installed and prints a warning with the Debian package alternative.

The installer itself supports localized help, diagnostics, progress, update, and success output in Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). When the system `gettext` command is available, it resolves the active locale from `LANGUAGE`, `LC_ALL`, `LC_MESSAGES`, and `LANG`, normalizes regional identifiers such as `pt-BR` to `pt_BR`, and downloads the matching `cartapacio-locale-<locale>.mo` asset from the selected release. If `gettext` is unavailable, no matching or valid catalog exists, the locale is unsupported or English, or the asset cannot be downloaded, the installer silently continues in English with identical output flow, file handling, and safety guarantees. `gettext` is optional and is not added as a required Cartapacio runtime dependency.

Running the same install command again updates or reinstalls an existing Cartapacio installation in place, even when the requested version is already installed, so it can repair a damaged or incomplete installation. The launcher, app bundle, desktop launcher, icon, and compiled translation catalogs are replaced atomically while your notebooks, preferences, saved state, and shell configuration stay untouched; a failed download or checksum verification leaves the existing installation unchanged.

Pass installer options after `bash -s --`:

```bash
# Install a specific release tag
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash -s -- --version 1.0.0

# Install under a custom prefix without changing shell configuration
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash -s -- --prefix "$HOME/apps/cartapacio" --no-modify-path
```

Supported options:

- `--version VERSION` — install a specific release (`1.0.0` or `v1.0.0`) instead of the latest release.
- `--prefix DIR` — install under `DIR` (default: `$HOME/.local`).
- `--no-modify-path` — do not update your shell rc file with `DIR/bin`.

The optional MCP CLI (`cartapacio-mcp`) requires Node.js 22 or newer on `PATH`; the installer does not block desktop installation when Node is absent, and invoking `cartapacio-mcp` reports the requirement clearly.

## Publish releases

Releases are published by pushing a version tag that matches `package.json`:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Validate metadata locally with `bash scripts/release/check-release-metadata.sh v1.0.0`. The `.github/workflows/release.yml` workflow gates publication on the reusable verify workflow and metadata check, then builds Ubuntu 26.04 Electron releases for `x86_64` and `aarch64` using `scripts/release/linux/package-release.sh` (which stages the Electron app bundle, launcher, icon, LICENSE, localized desktop entry and catalogs, builds the tarball, delegates `.deb` creation to `scripts/release/linux/build-deb.sh`, and delegates `.rpm` creation to `scripts/release/linux/build-rpm.sh`), validates shipped translation catalogs and headers before building, compiles `.po` sources for the locales listed in `po/LINGUAS` into staged `.mo`/`.json` catalogs, validates RPM metadata and the real package in a Fedora container, packages everything with checksums, re-validates the complete asset set, and creates the GitHub Release. Each release publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, `cartapacio_<version>_amd64.deb`, `cartapacio_<version>_arm64.deb`, `cartapacio-<version>-1.x86_64.rpm`, `cartapacio-<version>-1.aarch64.rpm`, `Cartapacio-<version>-arm64.zip`, `Cartapacio-<version>-x64.zip`, `Cartapacio-<version>-win32-x64.zip`, their matching `.sha256` checksum files, and one small locale asset per shipped locale: `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`. Release archives contain the compiled catalogs for all shipped locales under `share/locale/` (Linux) and `Contents/Resources/locale` (macOS) plus JSON catalogs under the app resources. Only `.pot`/`.po` text sources are stored in the repository; compiled catalogs are generated during release packaging.

The Windows release job runs on a GitHub-hosted `windows-2025` x64 runner. It stages `Cartapacio-win32-x64` with `scripts/release/windows/package-windows.ts --stage-only` and finalizes the deterministic unsigned ZIP with `scripts/release/windows/finalize-windows.ts --mode unsigned`, writing `Cartapacio-<version>-win32-x64.zip` plus `.sha256`. No signing secrets are required. The job runs the PowerShell installer smoke test before artifact upload, and publication re-validates the ZIP, checksum, archive layout, and gating before creating the GitHub Release. Optional signed finalizer modes remain available for future use but are not part of the official personal-project release workflow.

The macOS release job runs on GitHub-hosted `macos-15` (arm64) and `macos-15-intel` (x64) runners. It stages `Cartapacio.app` with `scripts/release/macos/package-macos.ts` (identity, `Info.plist`, `.icns` icon, bundled renderer/main resources, locale catalogs, LICENSE, and `cartapacio-mcp` launcher) and finalizes it with `scripts/release/macos/finalize-macos.ts --mode adhoc`, which ad-hoc signs the bundle, validates it, and creates the checksummed ZIP. No Developer ID or notarization secrets are required; official builds are ad-hoc signed and not notarized, and release notes explain the Gatekeeper approval path. ZIP/checksum/bundle validation failures block `publish`. Release publication re-validates every Linux, RPM, macOS, and Windows asset, including ZIP checksums and contents, before creating or updating the GitHub Release.

The verification workflow runs on push, pull request, and manual `workflow_dispatch` and builds macOS ad-hoc and Windows unsigned ZIPs without needing signing secrets. It uploads `macos-dry-run-arm64` and `macos-dry-run-x64` Actions artifacts containing the ad-hoc `Cartapacio-<version>-<arch>.zip`, its `.sha256`, and a validation log; download them from the workflow run's Artifacts section to inspect with `shasum -a 256 -c` and `unzip -l` or to smoke-test locally on a Mac without creating a release tag. The same verification workflow runs a Windows x64 job on `windows-2025` that uploads `windows-dry-run-x64` containing the unsigned `Cartapacio-<version>-win32-x64.zip`, its `.sha256`, and a validation log from the PowerShell installer/update/uninstall smoke on push, pull request, and manual `workflow_dispatch` runs. It also uploads unsigned dry-run RPMs and checksums as `rpm-dry-run-<arch>` artifacts for inspection with `rpm -qp` or installation in a Fedora container. Tag releases publish the same ad-hoc/unsigned packaging as GitHub Release assets with a build-verification warning in the release notes. See [CHANGELOG.md](https://github.com/knkillname/cartapacio/blob/main/CHANGELOG.md) for the release history and the [Release Checklist](development/release-checklist.md) for the pre-release verification steps.

## Prerequisites for running from source

Cartapacio uses Node.js 22+, Electron 45, electron-vite, TypeScript 5.9, Vue 3, Pinia, and the system gettext tools (`msgfmt`, `msgmerge`). On Ubuntu 26.04, install `rpm`, `cpio`, and `file` as well to run the fixture-based RPM packaging tests locally. Install dependencies with `npm ci`, then run the development app:

```bash
npm ci
npm run dev
```

Run the strict verification gate with `bash scripts/verify/verify.sh`; build a release tarball, `.deb`, and `.rpm` with `bash scripts/release/linux/package-release.sh --arch x86_64 --output dist` (the default Electron dist path is `node_modules/electron/dist`; override with `CARTAPACIO_ELECTRON_DIST` for fixtures). Run `bash scripts/release/linux/build-rpm.sh --stage <staged-tree> --version <version> --arch x86_64 --output dist/cartapacio-<version>-1.x86_64.rpm` to build an RPM from an existing staged tree. The packaged desktop launcher resolves both `/usr/lib` and `/usr/lib64` bundles and sets `CARTAPACIO_LOCALEDIR` to the installed `share/locale` directory; the Debian package installs an AppArmor profile plus a setuid `chrome-sandbox` fallback, while the RPM relies on its `%post` setuid fallback and Fedora CI validation. On Ubuntu, macOS and Windows host/staging/finalizer/installer logic runs as fixture, injected-platform, and static contract tests without platform tools; real macOS bundle build/ad-hoc packaging/installer smoke and Windows filesystem, packaged launch, and PowerShell installer smoke run in the GitHub-hosted macOS and Windows CI jobs rather than on an Ubuntu workstation. Run the platform-neutral gate with `bash scripts/verify/verify-platform.sh` (used by the macOS and Windows CI jobs), and run `node --import tsx scripts/release/macos/package-macos.ts --arch arm64 --output dist` plus `node --import tsx scripts/release/macos/finalize-macos.ts --mode adhoc --app dist/Cartapacio.app --arch arm64 --output-dir dist` on a Mac to stage and ad-hoc package locally.

Run the local MCP server from source with Node.js 22+ after building:

```bash
npm run mcp -- --notebook /path/to/notebook
```

The installed `cartapacio-mcp` command takes the same repeatable `--notebook <path>` options. Configure DeepSeek Harness automatically with `cartapacio-mcp --init dsh --notebook /path/to/notebook`, or see [MCP Server and DeepSeek Harness](user-guide/mcp.md) for one-prompt setup, manual client configuration, the tool/resource/prompt catalog, and safety boundaries. Developers can also read [MCP Server and OpenMCP](development/mcp-server.md) for the architecture and catalog workflow.

Back to [Development](development.md) or [Cartapacio Documentation](home.md).
