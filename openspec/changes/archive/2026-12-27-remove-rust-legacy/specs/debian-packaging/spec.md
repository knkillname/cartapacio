# Spec Delta

## MODIFIED Requirements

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
