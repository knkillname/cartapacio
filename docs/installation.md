---
mime: application/x-cartapacio-note
title: Installation
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T05:30:00+00:00
tags:
  - documentation
  - installation
---

# Installation

Cartapacio targets Ubuntu 26.04 with Electron 45, Vue 3, and TypeScript. You can install a published release with one command or build and run it from source.

## Install a release

### Install a Debian package

Every release publishes native Ubuntu 26.04 packages for `amd64` and `arm64`. Download the package matching your architecture (for example `cartapacio_<version>_amd64.deb` or `cartapacio_<version>_arm64.deb`) and install it with `apt`:

```bash
sudo apt install ./cartapacio_<version>_amd64.deb
```

`apt` resolves the package's runtime dependencies from Ubuntu repositories (GTK/Adwaita compatibility libraries plus the Electron runtime libraries NSS, ALSA, GBM, X11/XTest, XSS, and AT-SPI); use the `arm64` package on `aarch64` machines. The package installs `/usr/bin/cartapacio` and `/usr/bin/cartapacio-mcp`, the Electron application bundle under `/usr/lib/cartapacio/`, the localized desktop entry with its `%f` folder argument, the scalable icon, compiled translation catalogs under `/usr/share/locale/`, an AppArmor profile for the user-namespace sandbox, and license/copyright documentation under `/usr/share/doc/cartapacio/`. The `nodejs` dependency is used by the optional MCP CLI; the desktop app remains usable without Node.js. The package maintainer script also marks the bundled `chrome-sandbox` helper setuid as a fallback when needed.

To upgrade, install a newer `.deb` over the existing package with the same `sudo apt install ./cartapacio_<newer-version>_<arch>.deb` command. To remove Cartapacio, run `sudo apt remove cartapacio`; removal preserves your notebooks, preferences, window/recent state, and Trash outside the package. The one-line user-local installer below remains available as an alternative.

### Install with the one-line installer

Install the latest Cartapacio release on Ubuntu 26.04 with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

Or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

The installer detects `x86_64` or `aarch64`, checks the packaged runtime libraries and installs missing `libgtk-4-1` / `libadwaita-1-0` runtime packages when needed, downloads the matching `cartapacio-linux-<arch>.tar.gz` archive and its SHA-256 checksum from the latest GitHub release, verifies the archive, and installs the launchers under `~/.local/bin/cartapacio` and `~/.local/bin/cartapacio-mcp`, the Electron application bundle under `~/.local/lib/cartapacio/`, the generated localized desktop launcher and icon in the user's XDG data directories, and compiled translation catalogs under `~/.local/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`. The installed launcher resolves the app bundle and exports `CARTAPACIO_LOCALEDIR` for the installed locale directory. It adds `~/.local/bin` to your shell configuration when needed. The installed desktop entry preserves `Exec="<installed-binary>" %f` and `MimeType=inode/directory;`, so opening a notebook folder from the file manager or desktop launcher passes that folder to the same path-opening flow as running `cartapacio /path/to/notebook` in a terminal; forwarding to an already running window uses Electron's single-instance lock and `second-instance` forwarding.

The installer itself supports localized help, diagnostics, progress, update, and success output in Spanish (`es`), French (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`). When the system `gettext` command is available, it resolves the active locale from `LANGUAGE`, `LC_ALL`, `LC_MESSAGES`, and `LANG`, normalizes regional identifiers such as `pt-BR` to `pt_BR`, and downloads the matching `cartapacio-locale-<locale>.mo` asset from the selected release. If `gettext` is unavailable, no matching or valid catalog exists, the locale is unsupported or English, or the asset cannot be downloaded, the installer silently continues in English with identical output flow, file handling, and safety guarantees. `gettext` is optional and is not added as a required Cartapacio runtime dependency.

Running the same install command again updates or reinstalls an existing Cartapacio installation in place, even when the requested version is already installed, so it can repair a damaged or incomplete installation. The launcher, app bundle, desktop launcher, icon, and compiled translation catalogs are replaced atomically while your notebooks, preferences, saved state, and shell configuration stay untouched; a failed dependency check, download, or checksum verification leaves the existing installation unchanged.

Pass installer options after `bash -s --`:

```bash
# Install a specific release tag
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash -s -- --version 1.0.0

# Install under a custom prefix without changing shell configuration
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash -s -- --prefix "$HOME/apps/cartapacio" --no-modify-path
```

Supported options:

- `--version VERSION` — install a specific release (`1.0.0` or `v1.0.0`) instead of the latest release.
- `--prefix DIR` — install under `DIR` (default: `$HOME/.local`).
- `--no-modify-path` — do not update your shell rc file with `DIR/bin`.
- `--no-install-deps` — fail with the manual apt command instead of automatically installing missing runtime packages.

Cartapacio's packaged Electron runtime checks for `libgtk-4.so.1` and `libadwaita-1.so.0`, which are included by default on Ubuntu 26.04. If either is missing, the installer runs `apt-get` (through `sudo` when needed) to install `libgtk-4-1` and `libadwaita-1-0`, then re-checks the libraries before continuing. The optional MCP CLI (`cartapacio-mcp`) additionally requires Node.js 22 or newer on `PATH`; the installer does not block desktop installation when Node is absent, and invoking `cartapacio-mcp` reports the requirement clearly.

## Publish releases

Releases are published by pushing a version tag that matches `package.json`:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Validate metadata locally with `bash scripts/check-release-metadata.sh v1.0.0`. The `.github/workflows/release.yml` workflow gates publication on the reusable verify workflow and metadata check, then builds Ubuntu 26.04 Electron releases for `x86_64` and `aarch64` using `scripts/package-release.sh` (which stages the Electron app bundle, launcher, icon, LICENSE, localized desktop entry and catalogs, builds the tarball, and delegates `.deb` creation to `scripts/build-deb.sh`), validates shipped translation catalogs and headers before building, compiles `.po` sources for the locales listed in `po/LINGUAS` into staged `.mo`/`.json` catalogs, packages everything with checksums, re-validates the complete asset set, and creates the GitHub Release. Each release publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, `cartapacio_<version>_amd64.deb`, `cartapacio_<version>_arm64.deb`, their `.sha256` checksum files, and one small locale asset per shipped locale: `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`. Release archives contain the compiled catalogs for all shipped locales under `share/locale/` and JSON catalogs under the app resources. Only `.pot`/`.po` text sources are stored in the repository; compiled catalogs are generated during release packaging. See [CHANGELOG.md](https://github.com/knkillname/cartapacio/blob/main/CHANGELOG.md) for the release history and the [Release Checklist](development/release-checklist.md) for the pre-release verification steps.

## Prerequisites for running from source

Cartapacio uses Node.js 22+, Electron 45, electron-vite, TypeScript 5.9, Vue 3, Pinia, and the system gettext tools (`msgfmt`, `msgmerge`). Install dependencies with `npm ci`, then run the development app:

```bash
npm ci
npm run dev
```

Run the strict verification gate with `bash scripts/verify.sh`; build a release tarball and `.deb` with `bash scripts/package-release.sh --arch x86_64 --output dist` (the default Electron dist path is `node_modules/electron/dist`; override with `CARTAPACIO_ELECTRON_DIST` for fixtures). The packaged desktop launcher sets `CARTAPACIO_LOCALEDIR` to the installed `share/locale` directory, and the Debian package installs an AppArmor profile plus a setuid `chrome-sandbox` fallback for Ubuntu 26.04 sandbox support.

Run the local MCP server from source with Node.js 22+ after building:

```bash
npm run mcp -- --notebook /path/to/notebook
```

The installed `cartapacio-mcp` command takes the same repeatable `--notebook <path>` options. See [MCP Server and OpenMCP](development/mcp-server.md) for client configuration, the tool/resource/prompt catalog, and security model.

Back to [Development](development.md) or [Cartapacio Documentation](home.md).
