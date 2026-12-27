# Spec Delta

## MODIFIED Requirements

### Requirement: One-line release installer
The repository MUST provide `install.sh` at a stable raw URL that installs a prebuilt Cartapacio Electron release when fetched with `wget` or `curl` and piped to `bash`, without reading standard input and without requiring a Node, Rust, or GTK development toolchain.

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

### Requirement: User-local desktop installation
The installer MUST install Cartapacio under `$HOME/.local` by default, or under `--prefix DIR`, using standard XDG directories and atomic file replacement, placing the launcher in `<prefix>/bin/cartapacio` and the Electron app bundle in `<prefix>/lib/cartapacio/`.

#### Scenario: Default installation layout
- **WHEN** installation succeeds with the default prefix
- **THEN** the launcher is at `$HOME/.local/bin/cartapacio`, the Electron app bundle is under `$HOME/.local/lib/cartapacio/`, the desktop entry is at `$HOME/.local/share/applications/io.github.cartapacio.Cartapacio.desktop` with an absolute `Exec` path to the installed launcher and `%f`, the scalable icon is at `$HOME/.local/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`, and each shipped compiled catalog is at `$HOME/.local/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`

#### Scenario: Custom prefix
- **WHEN** the user passes `--prefix /path/to/prefix`
- **THEN** the launcher, app bundle, XDG data files, and locale catalogs are installed under that prefix instead of `$HOME/.local`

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
A GitHub Actions workflow MUST run on `v*` tags, validate the tag against `package.json`, build release Electron bundles on Ubuntu 26.04 for `x86_64` and `aarch64`, validate shipped catalogs and headers, generate the localized desktop entry, compile shipped catalogs into staging, and publish tarballs, SHA-256 checksums, Debian packages, and `cartapacio-locale-<locale>.mo` assets for every shipped locale. The 1.0 set MUST include `es`, `fr`, `de`, `pt_BR`, and `it`.

#### Scenario: Tag release assets
- **WHEN** a matching version tag such as `v0.1.0` is pushed
- **THEN** the workflow publishes `cartapacio-linux-x86_64.tar.gz`, `cartapacio-linux-aarch64.tar.gz`, their `.sha256` files, and `cartapacio-locale-es.mo`, `cartapacio-locale-fr.mo`, `cartapacio-locale-de.mo`, `cartapacio-locale-pt_BR.mo`, and `cartapacio-locale-it.mo`, where each archive contains the launcher, Electron app bundle, generated localized desktop entry, icon, `LICENSE`, and compiled catalogs for all shipped locales under one top-level directory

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
