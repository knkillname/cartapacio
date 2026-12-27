# debian-packaging Specification

## Purpose
Builds, validates, and publishes Debian packages for supported Ubuntu 26.04 architectures with standard system installation layout and resolved runtime dependencies.

## Requirements

### Requirement: Debian package build script
The repository MUST provide a reusable script that assembles a staged release tree into `cartapacio_<version>_<arch>.deb` packages for `amd64` and `arm64` using standard Debian packaging tools, with the package version taken from `Cargo.toml`, and MUST write outputs only to an explicit ignored or staging output directory.

#### Scenario: Build an amd64 package
- **WHEN** the packaging script runs with an `x86_64` release binary, generated desktop entry, icon, shipped locale catalogs, and license
- **THEN** it creates a valid `cartapacio_<version>_amd64.deb` whose `dpkg-deb --info` and `--contents` succeed

#### Scenario: Build an arm64 package
- **WHEN** the packaging script runs with an `aarch64` release binary and matching release metadata
- **THEN** it creates a valid `cartapacio_<version>_arm64.deb` with the arm64 architecture field

#### Scenario: Version and output are explicit
- **WHEN** `Cargo.toml` version is `1.0.0` and the output directory is supplied
- **THEN** the package filename and control `Version` field both use `1.0.0` and no `.deb` file is written into the repository tree

#### Scenario: Missing input fails before packaging
- **WHEN** a required input such as the binary, desktop entry, icon, catalog, or license is missing
- **THEN** the script exits non-zero with a clear diagnostic and leaves no partial `.deb` output

### Requirement: Debian package metadata and dependencies
Every generated package MUST include valid Debian control metadata (`Package`, `Version`, `Architecture`, `Maintainer`, `Section`, `Priority`, `Homepage`, `Description`, and `Installed-Size`), compute runtime shared-library dependencies with standard Debian tooling including GTK4 and libadwaita, and include Debian checksum metadata.

#### Scenario: Control metadata identifies Cartapacio
- **WHEN** `dpkg-deb --field` inspects a built package
- **THEN** the package is named `cartapacio`, uses the crate version, has the mapped Debian architecture, and reports the expected section, priority, maintainer, homepage, and description

#### Scenario: Runtime dependencies are declared
- **WHEN** `dpkg-deb --field` reads the package `Depends` field
- **THEN** it includes the shared-library dependencies computed from the binary, including the GTK4 and libadwaita runtime packages required on Ubuntu 26.04

#### Scenario: Package checksums cover installed files
- **WHEN** the package archive is extracted
- **THEN** its `DEBIAN/md5sums` entries match the installed regular files

### Requirement: Debian system installation layout
The package MUST install the executable at `/usr/bin/cartapacio`, the localized desktop entry at `/usr/share/applications/io.github.cartapacio.Cartapacio.desktop`, the scalable icon at `/usr/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg`, every shipped catalog at `/usr/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`, and license/copyright documentation under `/usr/share/doc/cartapacio/` with executable and data permissions suitable for system installation.

#### Scenario: Package contents use system paths
- **WHEN** `dpkg-deb --contents` lists a built package
- **THEN** the binary, desktop entry, icon, locale catalogs, and documentation appear only under `/usr/bin`, `/usr/share/applications`, `/usr/share/icons/hicolor/scalable/apps`, `/usr/share/locale`, and `/usr/share/doc/cartapacio` with no files under `/usr/local` or a user home

#### Scenario: Packaged binary and desktop launcher are usable
- **WHEN** the package is installed on Ubuntu 26.04
- **THEN** `cartapacio` is executable on `PATH` and the desktop entry launches it as `cartapacio` with the `%f` folder-path placeholder defined by the desktop template

#### Scenario: All shipped locales are packaged
- **WHEN** `po/LINGUAS` lists `es`, `fr`, `de`, `pt_BR`, and `it`
- **THEN** the package contains compiled catalogs at each shipped locale path and the localized desktop metadata is generated from the same catalogs

#### Scenario: License and copyright are installed
- **WHEN** the package is inspected under `/usr/share/doc/cartapacio`
- **THEN** MIT license and copyright information are present and read-only for normal users

### Requirement: Debian packaging verification tests
The test suite MUST build a fixture Debian package with the packaging script and assert package validity, metadata, system file layout, localization, executable permissions, and dependency declarations without requiring root privileges.

#### Scenario: Integration test builds and inspects a package
- **WHEN** the packaging test runs on a host with `dpkg-deb` and `dpkg-shlibdeps`
- **THEN** it creates a temporary fixture binary and staging tree, builds the `.deb`, and verifies `dpkg-deb --info`, `--contents`, and `--field` results

#### Scenario: Test fails on malformed package metadata or layout
- **WHEN** a fixture omits a catalog, uses a wrong architecture, or places a file outside the system layout
- **THEN** the packaging test fails with a diagnostic naming the missing or misplaced input
