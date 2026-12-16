# release-installer Specification

## Purpose

Provide a one-line, checksum-verified installation path from published GitHub releases into standard user-local desktop directories, together with reproducible tag-triggered release packaging for supported Ubuntu 26.04 architectures.

## Requirements

### Requirement: One-line release installer
The repository MUST provide `install.sh` at a stable raw URL that installs a prebuilt Cartapacio GitHub release when fetched with `wget` or `curl` and piped to `bash`, without reading standard input and without requiring a Rust toolchain.

#### Scenario: Latest release installation
- **WHEN** a user on Ubuntu 26.04 with an `x86_64` or `aarch64` CPU runs `wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash`
- **THEN** the installer downloads the matching `cartapacio-linux-<arch>.tar.gz` asset and its `.sha256` file from the latest GitHub release, verifies the checksum, and installs the binary, desktop entry, and icon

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
- **THEN** the executable is at `$HOME/.local/bin/cartapacio`, the desktop entry is at `$HOME/.local/share/applications/io.github.cartapacio.Cartapacio.desktop` with an absolute `Exec` path to the installed binary, and the scalable icon is at `$HOME/.local/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`

#### Scenario: Custom prefix
- **WHEN** the user passes `--prefix /path/to/prefix`
- **THEN** the binary and XDG data files are installed under that prefix instead of `$HOME/.local`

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
A GitHub Actions workflow MUST run on `v*` tags, validate that the tag matches the `Cargo.toml` version, build release binaries on Ubuntu 26.04 for `x86_64` and `aarch64`, and publish tarballs and SHA-256 checksums to the GitHub Release for that tag.

#### Scenario: Tag release assets
- **WHEN** a matching version tag such as `v0.1.0` is pushed
- **THEN** the workflow publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, and their `.sha256` files, where each archive contains the binary, desktop entry, icon, and `LICENSE` under one top-level directory

#### Scenario: Version mismatch fails
- **WHEN** a pushed `v*` tag does not match the `Cargo.toml` package version
- **THEN** the workflow fails before publishing a release

### Requirement: Installer documentation
`README.md` MUST document the one-line `wget` and `curl` installation commands, the install options, runtime dependency requirement, and how releases are published from tags.

#### Scenario: User discovers installation command
- **WHEN** a user reads the Quick Start section of `README.md`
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
- **WHEN** a user reads the Quick Start section of `README.md`
- **THEN** automatic runtime dependency installation and the `--no-install-deps` option are documented
