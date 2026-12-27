# Spec Delta

## MODIFIED Requirements

### Requirement: Debian package metadata and dependencies
Every generated package MUST include valid Debian control metadata (`Package`, `Version`, `Architecture`, `Maintainer`, `Section`, `Priority`, `Homepage`, `Description`, and `Installed-Size`), compute runtime shared-library dependencies with standard Debian tooling including Electron's GTK/NSS/GBM runtime libraries, include sandbox handling for Ubuntu 26.04, include Debian checksum metadata, and declare the `nodejs` runtime dependency required by the `cartapacio-mcp` CLI.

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
