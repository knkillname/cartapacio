# release-installer Specification

## Purpose

Provide a one-line, checksum-verified installation path from published GitHub releases into standard user-local desktop directories, together with reproducible tag-triggered release packaging for supported Ubuntu 26.04 architectures.

## Requirements

### Requirement: One-line release installer
The repository MUST provide `install/install-linux.sh` at a stable raw URL that installs a prebuilt Cartapacio Electron release when fetched with `wget` or `curl` and piped to `bash`, without reading standard input and without requiring a development toolchain or Node.js.

#### Scenario: Latest release installation
- **WHEN** a user on Ubuntu 26.04 with an `x86_64` or `aarch64` CPU runs `wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-linux.sh | bash`
- **THEN** the installer downloads the matching `cartapacio-linux-<arch>.tar.gz` asset and its `.sha256` file from the latest GitHub release, verifies the checksum, and installs the launcher, Electron app bundle, localized desktop entry, icon, and compiled locale catalogs

#### Scenario: Pinned version installation
- **WHEN** a user passes `--version 0.1.0` (with or without a leading `v`) after `bash -s --`
- **THEN** the installer downloads assets from the `v0.1.0` release tag instead of the latest release

#### Scenario: Unsupported platform rejection
- **WHEN** the installer runs on a non-Linux system or an unsupported CPU architecture
- **THEN** it exits non-zero with a clear diagnostic before downloading or writing files

#### Scenario: Checksum mismatch aborts
- **WHEN** the downloaded archive does not match its published SHA-256 checksum or the checksum download fails
- **THEN** the installer exits non-zero and leaves previously installed files untouched

### Requirement: User-local desktop installation
The installer MUST install Cartapacio under `$HOME/.local` by default, or under `--prefix DIR`, using standard XDG directories and atomic file replacement, placing the launchers in `<prefix>/bin/cartapacio` and `<prefix>/bin/cartapacio-mcp` and the Electron app bundle in `<prefix>/lib/cartapacio/`. The desktop application MUST remain usable without Node.js, while the MCP launcher requires Node.js 22+ on `PATH`.

#### Scenario: Default installation layout
- **WHEN** installation succeeds with the default prefix
- **THEN** the launchers are at `$HOME/.local/bin/cartapacio` and `$HOME/.local/bin/cartapacio-mcp`, the Electron app bundle is under `$HOME/.local/lib/cartapacio/`, the desktop entry is at `$HOME/.local/share/applications/io.github.cartapacio.Cartapacio.desktop` with an absolute `Exec` path to the installed launcher and `%f`, the scalable icon is at `$HOME/.local/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`, and each shipped compiled catalog is at `$HOME/.local/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`

#### Scenario: Custom prefix
- **WHEN** the user passes `--prefix /path/to/prefix`
- **THEN** both launchers, the app bundle, XDG data files, and locale catalogs are installed under that prefix instead of `$HOME/.local`

#### Scenario: Desktop app does not require the MCP Node runtime
- **WHEN** the installer runs on a host without Node.js installed
- **THEN** installation of the desktop launcher, app bundle, desktop entry, and locales succeeds and only the MCP launcher reports the missing Node.js runtime when invoked

#### Scenario: PATH update without --no-modify-path
- **WHEN** the binary directory is not on `PATH` and `--no-modify-path` is not passed
- **THEN** the installer adds one guarded PATH block to the user's shell rc file

#### Scenario: PATH update is skipped with --no-modify-path
- **WHEN** `--no-modify-path` is passed
- **THEN** the installer leaves shell rc files unchanged and prints the manual PATH command

#### Scenario: PATH update is idempotent
- **WHEN** the installer runs repeatedly with the same binary directory
- **THEN** the shell rc file contains only one Cartapacio marker block

### Requirement: User-local AppArmor sandbox integration
When Ubuntu restricts unprivileged user namespaces, `install/install-linux.sh` MUST generate and attempt to install an AppArmor profile granting `userns` to the installed `<prefix>/lib/cartapacio/cartapacio` binary, using administrator permission interactively when needed, skip the profile step without prompting in non-interactive runs, avoid reloading an already matching profile, and warn without aborting the installation if the profile cannot be installed.

#### Scenario: Interactive restricted Ubuntu install configures AppArmor
- **WHEN** the installer runs in an interactive terminal on Ubuntu where `kernel.apparmor_restrict_unprivileged_userns` is `1` and `apparmor_parser` is available
- **THEN** it asks for administrator permission through `sudo`, writes the user profile attached to the installed binary path, reloads it with `apparmor_parser`, and the application can launch from the desktop application grid with Electron's sandbox enabled

#### Scenario: Matching AppArmor profile avoids repeated sudo
- **WHEN** the generated profile already matches the installed prefix
- **THEN** the installer skips writing and reloading the profile without requesting administrator permission again

#### Scenario: Non-interactive install skips AppArmor prompt
- **WHEN** the installer runs without an interactive terminal
- **THEN** it completes the installation without prompting for `sudo` or writing an AppArmor profile

#### Scenario: AppArmor profile failure warns without aborting installation
- **WHEN** administrator permission is unavailable, declined, or `apparmor_parser` fails
- **THEN** the installer keeps the installed application files and prints a warning explaining that launching from the application grid may fail and how to rerun the installer or install the Debian package

### Requirement: Release archive packaging and publication
A GitHub Actions workflow MUST run on `v*` tags, validate the tag against `package.json`, build release Electron bundles on Ubuntu 26.04 for `x86_64` and `aarch64`, validate shipped catalogs and headers, generate the localized desktop entry, compile shipped catalogs into staging, and publish tarballs, SHA-256 checksums, Debian packages, and `cartapacio-locale-<locale>.mo` assets for every shipped locale. The 1.0 set MUST include `es`, `fr`, `de`, `pt_BR`, and `it`.

#### Scenario: Tag release assets
- **WHEN** a matching version tag such as `v0.1.0` is pushed
- **THEN** the workflow publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, their `.sha256` files, and `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`, where each archive contains the desktop launcher, the `cartapacio-mcp` launcher, Electron app bundle, generated localized desktop entry, icon, `LICENSE`, and compiled catalogs for all shipped locales under one top-level directory

#### Scenario: No compiled translation artifacts are committed
- **WHEN** the repository tree is inspected
- **THEN** it contains only `.pot` and `.po` translation sources and the `.desktop.in` template, with no `.mo` catalogs or generated localized desktop entries stored in version control

#### Scenario: Version mismatch fails
- **WHEN** a pushed `v*` tag does not match the `package.json` package version
- **THEN** the workflow fails before publishing a release

#### Scenario: Invalid shipped catalog fails before publishing
- **WHEN** a shipped catalog has invalid syntax, missing required headers, a stale template, or untranslated or fuzzy messages
- **THEN** the workflow fails before publishing any release assets

#### Scenario: Work-in-progress catalogs are not published
- **WHEN** a syntactically valid catalog is not listed in `po/LINGUAS`
- **THEN** release packaging excludes that locale from the archive, generated desktop entry, and published locale assets

### Requirement: Installer documentation
`docs/installation.md` MUST document the one-line `wget` and `curl` installation commands, the install options, runtime dependency requirement, in-place updates, same-version reinstallation, and how releases are published from tags, and MUST document the `cartapacio-mcp` launcher with its Node.js 22+ requirement and client configuration link, and `README.md` MUST link to that installation guide.

#### Scenario: User discovers installation command
- **WHEN** a user reads the Quick Start section of `README.md` or the installation guide
- **THEN** the one-line install commands and option flags for pinned versions, custom prefix, and skipping PATH modification are shown

#### Scenario: User discovers the MCP CLI requirement
- **WHEN** a user reads the installation guide
- **THEN** the guide identifies `cartapacio-mcp`, its Node.js 22+ runtime requirement, and links to the MCP server configuration documentation

### Requirement: In-place update of an existing installation
When Cartapacio is already installed under the selected prefix, rerunning `install/install-linux.sh` MUST update the existing installation in place using the same verified release flow, replacing the binary, desktop entry, icon, and compiled locale catalogs atomically and reporting that Cartapacio was updated.

#### Scenario: Rerunning the installer updates an existing installation
- **WHEN** a user who already installed Cartapacio under a prefix runs the same install command again, for the latest release or with `--version`
- **THEN** the installer downloads and verifies the requested release, replaces the binary, desktop entry, icon, and compiled locale catalogs in the same prefix, and reports that Cartapacio was updated successfully

#### Scenario: Update preserves user data and shell configuration
- **WHEN** the installer updates an existing installation
- **THEN** notebooks, preferences, and state outside the installed application files are unchanged, and the shell rc file keeps at most one Cartapacio PATH marker block

#### Scenario: Failed update leaves the existing installation untouched
- **WHEN** an update fails during download, checksum verification, or archive validation
- **THEN** the installer exits non-zero before replacing the existing binary, desktop entry, icon, or locale catalogs

#### Scenario: Installer documentation covers updates
- **WHEN** a user reads the Quick Start section of `README.md`
- **THEN** the documentation states that rerunning the install command updates an existing installation while preserving notebooks and preferences

### Requirement: Same-version reinstallation
Rerunning `install/install-linux.sh` MUST replace the binary, desktop entry, icon, and compiled locale catalogs even when the requested release version is already installed, so the command can repair damaged or incomplete installations.

#### Scenario: Reinstalling an unchanged version
- **WHEN** a user runs the installer for a release version that is already installed under the selected prefix, including when an installed binary or launcher is missing or corrupted
- **THEN** the installer downloads and verifies the release again, atomically replaces the binary, desktop entry, icon, and compiled locale catalogs, and reports that Cartapacio was updated successfully

#### Scenario: Failed reinstall preserves existing files
- **WHEN** an unchanged-version reinstall fails during download, checksum verification, or archive validation
- **THEN** the installer exits non-zero and leaves the existing installation files untouched

### Requirement: Changelog
The repository MUST maintain a `CHANGELOG.md` following the Keep a Changelog format and Semantic Versioning, with an `Unreleased` section and one dated section per published release, and `README.md` MUST link to it.

#### Scenario: Release history is documented
- **WHEN** a user reads `CHANGELOG.md`
- **THEN** it contains the Keep a Changelog introduction, an `Unreleased` section, dated sections for each published release, categorized changes, and comparison links for the repository releases

#### Scenario: Changelog is discoverable
- **WHEN** a user reads the release publishing instructions in `docs/installation.md`
- **THEN** the documentation links to `CHANGELOG.md` for the release history

### Requirement: Localized installer output
`install/install-linux.sh` MUST translate its user-facing help, diagnostics, progress, update, and success messages through the shared gettext catalog when a matching `cartapacio-locale-<locale>.mo` asset and the system `gettext` command are available, including for `es`, `fr`, `de`, `pt_BR`, and `it`. Missing localization support or an unavailable catalog MUST fall back silently to English without changing installer behavior, exit status, or file-safety guarantees.

#### Scenario: Matching locale translates installer output
- **WHEN** a user runs the installer with a locale that matches a published catalog asset for the selected release and `gettext` is available
- **THEN** the installer displays its help, error, progress, update, and success messages using the translated catalog messages

#### Scenario: Regional locales resolve to their shipped catalog
- **WHEN** the active locale resolves to Brazilian Portuguese, such as `pt_BR.UTF-8` or a hyphenated `pt-BR` locale identifier
- **THEN** the installer normalizes the locale name, downloads `cartapacio-locale-pt_BR.mo`, and displays Brazilian Portuguese messages

#### Scenario: Unsupported or missing catalog falls back to English
- **WHEN** the selected locale has no matching release catalog asset, English is selected, or the catalog cannot be downloaded or loaded
- **THEN** the installer proceeds in English without reporting a localization failure or changing its normal output flow

#### Scenario: Missing gettext command falls back to English
- **WHEN** the system `gettext` command is unavailable
- **THEN** the installer skips catalog localization, displays English messages, and completes installation, update, or repair normally

#### Scenario: Localization never weakens install safety
- **WHEN** localization is unavailable or falls back to English and installation, update, reinstallation, checksum validation, or archive validation succeeds or fails
- **THEN** file replacement, failure preservation, exit status, and output semantics remain identical to the English installer behavior

### Requirement: Debian release assets and publication
The tag-triggered release workflow MUST build and validate `cartapacio_<version>_amd64.deb` and `cartapacio_<version>_arm64.deb` from the same release binary and generated metadata as the tarballs, publish their `.sha256` checksums alongside the existing release assets, and fail before publishing if either package or checksum is missing or invalid.

#### Scenario: Release publishes both Debian architectures
- **WHEN** a matching release tag is pushed and the quality gate succeeds
- **THEN** the GitHub Release contains both `.deb` packages, their `.sha256` files, the existing tarballs and checksums, and the shipped locale catalog assets

#### Scenario: Missing or invalid Debian package blocks publication
- **WHEN** either Debian package or checksum is missing from the build artifacts or fails `dpkg-deb --info` validation
- **THEN** the publish job fails before creating or updating the GitHub Release

#### Scenario: Debian build uses the release binary
- **WHEN** the package is built in the release matrix
- **THEN** its version matches `package.json`, its architecture matches the matrix target, and its binary and locales come from the same staged release inputs as the tarball

### Requirement: Debian installation documentation
`docs/installation.md` and `README.md` MUST document installing the published `.deb` with `apt`, dependency resolution from Ubuntu repositories, upgrading to a newer `.deb`, and removing the package with `apt`, while keeping the one-line installer documented as the alternative.

#### Scenario: User discovers both installation paths
- **WHEN** a user reads the installation guide or the README quick start
- **THEN** both the one-line release installer and the `.deb` package installation command are shown with the supported architectures

#### Scenario: Upgrade and removal instructions are documented
- **WHEN** a user wants to upgrade or remove the `.deb` installation
- **THEN** the guide shows the `apt` commands that upgrade from a newer package file and remove Cartapacio without deleting user notebooks or preferences

### Requirement: Development build publication workflow
A GitHub Actions workflow MUST run on pushes to `main` and manual dispatch to build Linux (`x86_64`, `aarch64`), macOS (`arm64`, `x64`), and Windows (`x64`) development artifacts, validate them, and create or update a GitHub prerelease tagged `dev`. Publication MUST upload the development assets with checksums and MUST NOT change the latest stable release.

#### Scenario: Main push updates the dev prerelease
- **WHEN** a commit is pushed to `main` or the workflow is dispatched manually
- **THEN** the workflow builds Linux tarballs plus locale catalogs, macOS `Cartapacio-dev-<arch>.zip` files, and `Cartapacio-dev-win32-x64.zip`, verifies their checksums/layout, and uploads or replaces them on the prerelease tagged `dev` with a warning that the build is unstable

#### Scenario: Stable latest release remains stable
- **WHEN** the development workflow publishes the `dev` prerelease
- **THEN** the `dev` release is marked prerelease and the installers' default `releases/latest` resolution continues to select the latest stable release

### Requirement: Linux development installer option
`install/install-linux.sh` MUST accept `--dev` to install the development artifacts from the `dev` prerelease tag using the same checksum verification, atomic replacement, and layout checks as stable installs. It MUST reject combining `--dev` with a pinned version, display the development warning, and support localized output and the existing download-base override.

#### Scenario: Linux dev installation uses dev assets
- **WHEN** a user runs `install-linux.sh --dev`
- **THEN** the installer prints a warning that development builds are unstable and used at the user's own risk, downloads `cartapacio-linux-<arch>.tar.gz`, its checksum, and locale catalogs from the `dev` release tag, verifies the checksum, and installs using the standard layout

#### Scenario: Linux dev conflicts with pinned version
- **WHEN** a user passes `--dev` together with `--version` or a version environment variable
- **THEN** the installer exits non-zero with a clear diagnostic before downloading or writing files

#### Scenario: Linux dev download failure is clear
- **WHEN** the `dev` prerelease assets cannot be downloaded
- **THEN** the installer exits non-zero with a development-specific diagnostic and leaves the existing installation untouched

### Requirement: Development channel documentation
Installation documentation MUST describe the `--dev` / `-Dev` development options, the `dev` prerelease source, the stability warning and user responsibility, and that development builds are not stable release candidates or auto-updates.

#### Scenario: Reader finds the development option
- **WHEN** a reader opens the installation guide
- **THEN** the guide documents `--dev` for Linux/macOS and `-Dev` for Windows, the `dev` prerelease tag, and the explicit warning about unstable builds

#### Scenario: Reader sees stable remains the default
- **WHEN** a reader uses the installer without a development flag
- **THEN** the documentation states that the default remains the latest stable GitHub release
