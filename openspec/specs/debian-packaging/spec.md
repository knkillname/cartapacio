# debian-packaging Specification

## Purpose
Builds, validates, and publishes Debian packages for supported Ubuntu 26.04 architectures with standard system installation layout and resolved runtime dependencies.

## Requirements

### Requirement: Debian package build script
The repository MUST provide a reusable script that assembles a staged Electron release tree into `cartapacio_<version>_<arch>.deb` packages for `amd64` and `arm64` using standard Debian packaging tools, with the package version taken from `package.json`, and MUST write outputs only to an explicit ignored or staging output directory.

#### Scenario: Build an amd64 package
- **WHEN** the packaging script runs with an `x86_64` release Electron launcher/app bundle, generated desktop entry, icon, shipped locale catalogs, and license
- **THEN** it creates a valid `cartapacio_<version>_amd64.deb` whose `dpkg-deb --info` and `--contents` succeed

#### Scenario: Build an arm64 package
- **WHEN** the packaging script runs with an `aarch64` release Electron bundle and matching release metadata
- **THEN** it creates a valid `cartapacio_<version>_arm64.deb` with the arm64 architecture field

#### Scenario: Version and output are explicit
- **WHEN** `package.json` version is `1.0.0` and the output directory is supplied
- **THEN** the package filename and control `Version` field both use `1.0.0` and no `.deb` file is written into the repository tree

#### Scenario: Missing input fails before packaging
- **WHEN** a required input such as the launcher, Electron app bundle, desktop entry, icon, catalog, or license is missing
- **THEN** the script exits non-zero with a clear diagnostic and leaves no partial `.deb` output

### Requirement: Debian package metadata and dependencies
Every generated package MUST include valid Debian control metadata (`Package`, `Version`, `Architecture`, `Maintainer`, `Section`, `Priority`, `Homepage`, `Description`, and `Installed-Size`), compute runtime shared-library dependencies with standard Debian tooling including Electron's GTK 3, NSS, and GBM runtime libraries, include sandbox handling for Ubuntu 26.04, include Debian checksum metadata, and declare the `nodejs` runtime dependency required by the `cartapacio-mcp` CLI.

#### Scenario: Control metadata identifies Cartapacio
- **WHEN** `dpkg-deb --field` inspects a built package
- **THEN** the package is named `cartapacio`, uses the `package.json` version, has the mapped Debian architecture, and reports the expected section, priority, maintainer, homepage, and description

#### Scenario: Runtime dependencies are declared
- **WHEN** `dpkg-deb --field` reads the package `Depends` field
- **THEN** it includes the shared-library dependencies computed from the Electron binary plus declared Ubuntu 26.04 runtime packages needed by Electron and the sandbox integration, and the `nodejs` dependency needed by `cartapacio-mcp`

#### Scenario: Package checksums cover installed files
- **WHEN** the package archive is extracted
- **THEN** its `DEBIAN/md5sums` entries match the installed regular files

### Requirement: Debian system installation layout
The package MUST install the launchers at `/usr/bin/cartapacio` and `/usr/bin/cartapacio-mcp`, the Electron app bundle under `/usr/lib/cartapacio/`, the localized desktop entry, scalable icon, shipped locale catalogs, required Ubuntu 26.04 sandbox policy/helper files, and license/copyright under `/usr/share/doc/cartapacio/` with system-appropriate permissions.

#### Scenario: Package contents use system paths
- **WHEN** `dpkg-deb --contents` lists a built package
- **THEN** both launchers, the Electron app bundle, desktop entry, icon, locale catalogs, documentation, and sandbox integration appear only under `/usr/bin`, `/usr/lib/cartapacio`, `/usr/share/applications`, `/usr/share/icons/hicolor/scalable/apps`, `/usr/share/locale`, `/usr/share/doc/cartapacio`, and system sandbox paths with no files under `/usr/local` or a user home

#### Scenario: Packaged binary and desktop launcher are usable
- **WHEN** the package is installed on Ubuntu 26.04
- **THEN** `cartapacio` is executable on `PATH`, the Electron bundle launches, the desktop entry launches the launcher with the `%f` folder-path placeholder defined by the desktop template, and `cartapacio-mcp` is executable on `PATH` for stdio MCP clients

#### Scenario: All shipped locales are packaged
- **WHEN** `po/LINGUAS` lists `es`, `fr`, `de`, `pt_BR`, and `it`
- **THEN** the package contains compiled catalogs at each shipped locale path and the localized desktop metadata is generated from the same catalogs

#### Scenario: License and copyright are installed
- **WHEN** the package is inspected under `/usr/share/doc/cartapacio`
- **THEN** MIT license and copyright information are present and read-only for normal users

### Requirement: Debian packaging verification tests
The test suite MUST build a fixture Debian package with the packaging script and assert package validity, metadata, system file layout, localization, executable permissions, dependency declarations, and the `cartapacio-mcp` launcher without requiring root privileges.

#### Scenario: Integration test builds and inspects a package
- **WHEN** the packaging test runs on a host with `dpkg-deb` and `dpkg-shlibdeps`
- **THEN** it creates a temporary fixture binary and staging tree, builds the `.deb`, and verifies `dpkg-deb --info`, `--contents`, and `--field` results including the MCP launcher and `nodejs` dependency

#### Scenario: Test fails on malformed package metadata or layout
- **WHEN** a fixture omits a catalog, omits the MCP launcher, uses a wrong architecture, or places a file outside the system layout
- **THEN** the packaging test fails with a diagnostic naming the missing or misplaced input

### Requirement: Debian package CI dry run
The verification workflow MUST build, validate, and upload Debian package dry-run artifacts for the supported Ubuntu 26.04 x86_64 and aarch64 runners inside the Linux matrix job for every push, pull request, manual dispatch, and reusable release verification call without publishing a GitHub Release.

#### Scenario: Ubuntu 26.04 builds and validates a Debian package
- **WHEN** the Linux verification matrix job runs on an Ubuntu 26.04 runner for its matrix architecture
- **THEN** it installs Debian packaging dependencies, builds Linux release assets with `scripts/release/linux/package-release.sh --arch "${{ matrix.arch }}" --output dist`, verifies the tarball/deb checksum, `dpkg-deb --info`, `Package`/`Version`/`Architecture` fields, MCP launcher/desktop/icon/locale/AppArmor/license contents, and fails on any missing or malformed output

#### Scenario: Debian dry-run artifact is downloadable
- **WHEN** the `.deb` validation succeeds on a push, pull request, or manual `workflow_dispatch`
- **THEN** the Linux matrix job uploads `deb-dry-run-<arch>` containing `cartapacio_<version>_<deb-arch>.deb` and its `.sha256` (including `deb-dry-run-x86_64` for `x86_64`) as a downloadable workflow artifact without creating a release tag

#### Scenario: Debian job cannot be skipped by repository variables
- **WHEN** the verification workflow is inspected or triggered
- **THEN** the Linux verification job has no job-level `if` condition, includes Debian build/validation/upload steps alongside RPM/Fedora validation, and runs on every trigger
