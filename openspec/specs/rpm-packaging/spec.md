# rpm-packaging Specification

## Purpose

Provide native RPM packages for Cartapacio on RPM-based Linux distributions with reproducible staging, standard package metadata, validated dependencies and file layout, and release publication alongside the existing Linux assets.

## Requirements

### Requirement: RPM package build script
The repository MUST provide a reusable RPM build script that assembles the existing staged release tree into `cartapacio-<version>-1.<arch>.rpm` for `x86_64` and `aarch64` using `rpmbuild`, takes the version from `package.json`, writes only to an explicit ignored output directory, and writes a matching `.sha256` checksum.

#### Scenario: Builds a valid RPM from a staged tree
- **WHEN** the RPM build script runs against a complete staged Electron release tree for a supported architecture
- **THEN** it produces `cartapacio-<version>-1.<arch>.rpm` and its `.sha256` file, with package name, version, architecture, license, URL, and summary present in RPM metadata

#### Scenario: Missing staged inputs or unsupported architecture fails
- **WHEN** a required staged file or shipped locale catalog is missing, or an unsupported architecture is requested
- **THEN** the script exits non-zero before writing a valid-looking package or checksum

### Requirement: RPM metadata, dependencies, and system layout
Every generated RPM MUST use automatic ELF dependency generation for the Electron binary and its bundled libraries, declare the `nodejs` runtime dependency required by `cartapacio-mcp`, install the launchers, application bundle, localized desktop entry, scalable icon, shipped locale catalogs, and `LICENSE` under standard Linux system paths, and mark the bundled `chrome-sandbox` helper setuid during `%post`.

#### Scenario: Metadata and runtime dependencies are coherent
- **WHEN** a built RPM is inspected with `rpm -qp` metadata and dependency queries
- **THEN** it reports the expected package identity and architecture, requires the Electron runtime sonames or corresponding RPM packages plus `nodejs`, and does not contain Ubuntu-specific package names or Debian control metadata

#### Scenario: Installed package layout and sandbox permissions are available
- **WHEN** the RPM is installed in the Fedora validation environment
- **THEN** both launchers are executable, the app bundle is under the architecture-appropriate library directory, desktop entry/icon/locales/LICENSE are installed, and `chrome-sandbox` is setuid when present

#### Scenario: RPM does not copy Debian-only hardening
- **WHEN** the RPM payload is inspected
- **THEN** it does not install the Debian AppArmor profile or Debian `md5sums` metadata

### Requirement: Fedora RPM runtime validation
CI MUST validate the real RPM package in a Fedora container for each published architecture by installing it with the native package manager, launching the packaged application against a fixture notebook under a headless display, upgrading or reinstalling it, and uninstalling it while preserving user notebooks, preferences, and state.

#### Scenario: Install, launch, and remove in Fedora
- **WHEN** the Fedora validation job installs the built RPM, starts `cartapacio` with a fixture notebook under Xvfb, reinstalls or upgrades the RPM, and removes it
- **THEN** installation and launch succeed, the packaged Electron application renders the fixture page, reinstall/upgrade succeeds without touching notebook bytes, and uninstall leaves user data outside the package intact

#### Scenario: Ubuntu-local structural verification works without Fedora
- **WHEN** a contributor on Ubuntu 26.04 installs the Ubuntu `rpm` tooling and runs the RPM packaging test suite with a fixture Electron distribution
- **THEN** the fixture RPM is built and its metadata, payload, scriptlets, dependencies, and checksum are validated locally without requiring a Fedora host, while the Fedora runtime check remains a CI requirement

#### Scenario: CI dry run uploads a downloadable RPM artifact
- **WHEN** the verification workflow runs on a push, pull request, or manual `workflow_dispatch` without creating a release tag
- **THEN** the job builds and validates the RPM and uploads the resulting package plus checksum as a downloadable workflow artifact for local inspection, without publishing a GitHub Release

### Requirement: RPM release assets and publication
The release workflow MUST build, validate, and publish `cartapacio-<version>-1.x86_64.rpm`, `cartapacio-<version>-1.aarch64.rpm`, and their `.sha256` files alongside the existing Linux release assets, and MUST block publication when either RPM or checksum is missing or fails package validation.

#### Scenario: Release publishes both RPM architectures
- **WHEN** a matching version tag release builds both supported architectures
- **THEN** the GitHub Release includes both RPM files and checksum files, and the release validation step verifies their checksums and RPM metadata before publication

#### Scenario: Missing or invalid RPM blocks publication
- **WHEN** an RPM artifact is missing, its checksum is absent, or `rpm -qp` validation fails
- **THEN** the release publication step fails before creating or updating the GitHub Release

#### Scenario: Downloaded RPM installs without a package repository
- **WHEN** a user downloads the RPM and matching `.sha256` from the GitHub Release, verifies the checksum, and installs the local file with the RPM-based distribution's package manager
- **THEN** installation succeeds without requiring a third-party DNF/Zypper repository or official store listing
