# Spec Delta

## MODIFIED Requirements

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
