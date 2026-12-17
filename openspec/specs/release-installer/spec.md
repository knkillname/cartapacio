# release-installer Specification

## Purpose

Provide a one-line, checksum-verified installation path from published GitHub releases into standard user-local desktop directories, together with reproducible tag-triggered release packaging for supported Ubuntu 26.04 architectures.

## Requirements

### Requirement: One-line release installer
The repository MUST provide `install.sh` at a stable raw URL that installs a prebuilt Cartapacio GitHub release when fetched with `wget` or `curl` and piped to `bash`, without reading standard input and without requiring a Rust toolchain.

#### Scenario: Latest release installation
- **WHEN** a user on Ubuntu 26.04 with an `x86_64` or `aarch64` CPU runs `wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash`
- **THEN** the installer downloads the matching `cartapacio-linux-<arch>.tar.gz` asset and its `.sha256` file from the latest GitHub release, verifies the checksum, and installs the binary, localized desktop entry, icon, and compiled locale catalogs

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
The installer MUST install Cartapacio under `$HOME/.local` by default, or under `--prefix DIR`, using standard XDG directories and atomic file replacement.

#### Scenario: Default installation layout
- **WHEN** installation succeeds with the default prefix
- **THEN** the executable is at `$HOME/.local/bin/cartapacio`, the desktop entry is at `$HOME/.local/share/applications/io.github.cartapacio.Cartapacio.desktop` with an absolute `Exec` path to the installed binary, the scalable icon is at `$HOME/.local/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`, and each shipped compiled catalog is at `$HOME/.local/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`

#### Scenario: Custom prefix
- **WHEN** the user passes `--prefix /path/to/prefix`
- **THEN** the binary, XDG data files, and locale catalogs are installed under that prefix instead of `$HOME/.local`

#### Scenario: PATH update without --no-modify-path
- **WHEN** the binary directory is not on `PATH` and `--no-modify-path` is not passed
- **THEN** the installer adds one guarded PATH block to the user's shell rc file

#### Scenario: PATH update is skipped with --no-modify-path
- **WHEN** `--no-modify-path` is passed
- **THEN** the installer leaves shell rc files unchanged and prints the manual PATH command

#### Scenario: PATH update is idempotent
- **WHEN** the installer runs repeatedly with the same binary directory
- **THEN** the shell rc file contains only one Cartapacio marker block

### Requirement: Release archive packaging and publication
A GitHub Actions workflow MUST run on `v*` tags, validate that the tag matches the `Cargo.toml` version, build release binaries on Ubuntu 26.04 for `x86_64` and `aarch64`, generate the localized desktop entry from the `.desktop.in` template and source catalogs, compile `.mo` catalogs from source `.po` files into release staging, and publish tarballs and SHA-256 checksums to the GitHub Release for that tag.

#### Scenario: Tag release assets
- **WHEN** a matching version tag such as `v0.1.0` is pushed
- **THEN** the workflow publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, and their `.sha256` files, where each archive contains the binary, generated localized desktop entry, icon, `LICENSE`, and compiled locale catalogs under one top-level directory

#### Scenario: No compiled translation artifacts are committed
- **WHEN** the repository tree is inspected
- **THEN** it contains only `.pot` and `.po` translation sources and the `.desktop.in` template, with no `.mo` catalogs or generated localized desktop entries stored in version control

#### Scenario: Version mismatch fails
- **WHEN** a pushed `v*` tag does not match the `Cargo.toml` package version
- **THEN** the workflow fails before publishing a release

### Requirement: Installer documentation
`docs/installation.md` MUST document the one-line `wget` and `curl` installation commands, the install options, runtime dependency requirement, in-place updates, same-version reinstallation, and how releases are published from tags, and `README.md` MUST link to that installation guide.

#### Scenario: User discovers installation command
- **WHEN** a user reads the Quick Start section of `README.md` or the installation guide
- **THEN** the one-line install commands and option flags for pinned versions, custom prefix, and skipping PATH modification are shown

### Requirement: Automatic runtime dependency installation
The installer MUST install missing GTK 4 and libadwaita runtime packages (`libgtk-4-1` and `libadwaita-1-0`) through `apt-get` before downloading Cartapacio, using `sudo` when not running as root, and MUST re-check the shared libraries after installation.

#### Scenario: Missing libraries are installed automatically
- **WHEN** `libgtk-4.so.1` or `libadwaita-1.so.0` is missing and the installer runs as root or as a user with `sudo` and `apt-get`
- **THEN** it runs `apt-get update` and installs `libgtk-4-1` and `libadwaita-1-0` non-interactively, re-checks the libraries, and continues with the release installation when they are present

#### Scenario: Automatic installation can be disabled
- **WHEN** the user passes `--no-install-deps` and a runtime library is missing
- **THEN** the installer exits non-zero before downloading or writing files and prints the manual `sudo apt install libgtk-4-1 libadwaita-1-0` command

#### Scenario: Dependency installation failure is actionable
- **WHEN** `apt-get` or `sudo` is unavailable, package installation fails, or the libraries are still missing after installation
- **THEN** the installer exits non-zero without writing Cartapacio files and prints the manual apt command

#### Scenario: Installer documentation covers dependencies
- **WHEN** a user reads the installation guide
- **THEN** automatic runtime dependency installation and the `--no-install-deps` option are documented

### Requirement: In-place update of an existing installation
When Cartapacio is already installed under the selected prefix, rerunning `install.sh` MUST update the existing installation in place using the same verified release flow, replacing the binary, desktop entry, icon, and compiled locale catalogs atomically and reporting that Cartapacio was updated.

#### Scenario: Rerunning the installer updates an existing installation
- **WHEN** a user who already installed Cartapacio under a prefix runs the same install command again, for the latest release or with `--version`
- **THEN** the installer downloads and verifies the requested release, replaces the binary, desktop entry, icon, and compiled locale catalogs in the same prefix, and reports that Cartapacio was updated successfully

#### Scenario: Update preserves user data and shell configuration
- **WHEN** the installer updates an existing installation
- **THEN** notebooks, preferences, and state outside the installed application files are unchanged, and the shell rc file keeps at most one Cartapacio PATH marker block

#### Scenario: Failed update leaves the existing installation untouched
- **WHEN** an update fails during dependency installation, download, checksum verification, or archive validation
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
- **WHEN** an unchanged-version reinstall fails during dependency installation, download, checksum verification, or archive validation
- **THEN** the installer exits non-zero and leaves the existing installation files untouched

### Requirement: Changelog
The repository MUST maintain a `CHANGELOG.md` following the Keep a Changelog format and Semantic Versioning, with an `Unreleased` section and one dated section per published release, and `README.md` MUST link to it.

#### Scenario: Release history is documented
- **WHEN** a user reads `CHANGELOG.md`
- **THEN** it contains the Keep a Changelog introduction, an `Unreleased` section, dated sections for each published release, categorized changes, and comparison links for the repository releases

#### Scenario: Changelog is discoverable
- **WHEN** a user reads the release publishing instructions in `docs/installation.md`
- **THEN** the documentation links to `CHANGELOG.md` for the release history
