# Spec Delta

## MODIFIED Requirements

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
When Cartapacio is already installed under the selected prefix, rerunning `install.sh` MUST update the existing installation in place using the same verified release flow, replacing the binary, desktop entry, and icon atomically and reporting that Cartapacio was updated.

#### Scenario: Rerunning the installer updates an existing installation
- **WHEN** a user who already installed Cartapacio under a prefix runs the same install command again, for the latest release or with `--version`
- **THEN** the installer downloads and verifies the requested release, replaces the binary, desktop entry, and icon in the same prefix, and reports that Cartapacio was updated successfully

#### Scenario: Update preserves user data and shell configuration
- **WHEN** the installer updates an existing installation
- **THEN** notebooks, preferences, and state outside the installed application files are unchanged, and the shell rc file keeps at most one Cartapacio PATH marker block

#### Scenario: Failed update leaves the existing installation untouched
- **WHEN** an update fails during dependency installation, download, checksum verification, or archive validation
- **THEN** the installer exits non-zero before replacing the existing binary, desktop entry, or icon

#### Scenario: Installer documentation covers updates
- **WHEN** a user reads the installation guide
- **THEN** the documentation states that rerunning the install command updates an existing installation while preserving notebooks and preferences

### Requirement: Changelog
The repository MUST maintain a `CHANGELOG.md` following the Keep a Changelog format and Semantic Versioning, with an `Unreleased` section and one dated section per published release, and `README.md` MUST link to it.

#### Scenario: Release history is documented
- **WHEN** a user reads `CHANGELOG.md`
- **THEN** it contains the Keep a Changelog introduction, an `Unreleased` section, dated sections for each published release, categorized changes, and comparison links for the repository releases

#### Scenario: Changelog is discoverable
- **WHEN** a user reads the release publishing instructions in `docs/installation.md`
- **THEN** the documentation links to `CHANGELOG.md` for the release history
