# Spec Delta

## MODIFIED Requirements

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
Every generated package MUST include valid Debian control metadata (`Package`, `Version`, `Architecture`, `Maintainer`, `Section`, `Priority`, `Homepage`, `Description`, and `Installed-Size`), compute runtime shared-library dependencies with standard Debian tooling including Electron's GTK/NSS/GBM runtime libraries, include sandbox handling for Ubuntu 26.04, and include Debian checksum metadata.

#### Scenario: Control metadata identifies Cartapacio
- **WHEN** `dpkg-deb --field` inspects a built package
- **THEN** the package is named `cartapacio`, uses the `package.json` version, has the mapped Debian architecture, and reports the expected section, priority, maintainer, homepage, and description

#### Scenario: Runtime dependencies are declared
- **WHEN** `dpkg-deb --field` reads the package `Depends` field
- **THEN** it includes the shared-library dependencies computed from the Electron binary plus declared Ubuntu 26.04 runtime packages needed by Electron and the sandbox integration

#### Scenario: Package checksums cover installed files
- **WHEN** the package archive is extracted
- **THEN** its `DEBIAN/md5sums` entries match the installed regular files

### Requirement: Debian system installation layout
The package MUST install the launcher at `/usr/bin/cartapacio`, the Electron app bundle under `/usr/lib/cartapacio/`, the localized desktop entry, scalable icon, shipped locale catalogs, required Ubuntu 26.04 sandbox policy/helper files, and license/copyright under `/usr/share/doc/cartapacio/` with system-appropriate permissions.

#### Scenario: Package contents use system paths
- **WHEN** `dpkg-deb --contents` lists a built package
- **THEN** the launcher, Electron app bundle, desktop entry, icon, locale catalogs, documentation, and sandbox integration appear only under `/usr/bin`, `/usr/lib/cartapacio`, `/usr/share/applications`, `/usr/share/icons/hicolor/scalable/apps`, `/usr/share/locale`, `/usr/share/doc/cartapacio`, and system sandbox paths with no files under `/usr/local` or a user home

#### Scenario: Packaged binary and desktop launcher are usable
- **WHEN** the package is installed on Ubuntu 26.04
- **THEN** `cartapacio` is executable on `PATH`, the Electron bundle launches, and the desktop entry launches the launcher with the `%f` folder-path placeholder defined by the desktop template

#### Scenario: All shipped locales are packaged
- **WHEN** `po/LINGUAS` lists `es`, `fr`, `de`, `pt_BR`, and `it`
- **THEN** the package contains compiled catalogs at each shipped locale path and the localized desktop metadata is generated from the same catalogs

#### Scenario: License and copyright are installed
- **WHEN** the package is inspected under `/usr/share/doc/cartapacio`
- **THEN** MIT license and copyright information are present and read-only for normal users
