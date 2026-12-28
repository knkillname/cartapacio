# Spec Delta

## REMOVED Requirements

### Requirement: Automatic runtime dependency installation
**Reason**: The Electron application does not link GTK 4 or libadwaita; the installer must not prompt for or install those unused packages.
**Migration**: Remove the `--no-install-deps` option and use the declared Ubuntu 26.04 Electron runtime packages, including GTK 3, NSS, ALSA, GBM, X11/XTest, XSS, and AT-SPI.

## MODIFIED Requirements

### Requirement: One-line release installer
The repository MUST provide `install.sh` at a stable raw URL that installs a prebuilt Cartapacio Electron release when fetched with `wget` or `curl` and piped to `bash`, without reading standard input and without requiring a development toolchain or Node.js.

#### Scenario: Latest release installation
- **WHEN** a user on Ubuntu 26.04 with an `x86_64` or `aarch64` CPU runs `wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash`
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

### Requirement: In-place update of an existing installation
When Cartapacio is already installed under the selected prefix, rerunning `install.sh` MUST update the existing installation in place using the same verified release flow, replacing the binary, desktop entry, icon, and compiled locale catalogs atomically and reporting that Cartapacio was updated.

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
Rerunning `install.sh` MUST replace the binary, desktop entry, icon, and compiled locale catalogs even when the requested release version is already installed, so the command can repair damaged or incomplete installations.

#### Scenario: Reinstalling an unchanged version
- **WHEN** a user runs the installer for a release version that is already installed under the selected prefix, including when an installed binary or launcher is missing or corrupted
- **THEN** the installer downloads and verifies the release again, atomically replaces the binary, desktop entry, icon, and compiled locale catalogs, and reports that Cartapacio was updated successfully

#### Scenario: Failed reinstall preserves existing files
- **WHEN** an unchanged-version reinstall fails during download, checksum verification, or archive validation
- **THEN** the installer exits non-zero and leaves the existing installation files untouched

### Requirement: Localized installer output
`install.sh` MUST translate its user-facing help, diagnostics, progress, update, and success messages through the shared gettext catalog when a matching `cartapacio-locale-<locale>.mo` asset and the system `gettext` command are available, including for `es`, `fr`, `de`, `pt_BR`, and `it`. Missing localization support or an unavailable catalog MUST fall back silently to English without changing installer behavior, exit status, or file-safety guarantees.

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
