# Spec Delta

## ADDED Requirements

### Requirement: Same-version reinstallation
Rerunning `install.sh` MUST replace the binary, desktop entry, and icon even when the requested release version is already installed, so the command can repair damaged or incomplete installations.

#### Scenario: Reinstalling an unchanged version
- **WHEN** a user runs the installer for a release version that is already installed under the selected prefix, including when an installed binary or launcher is missing or corrupted
- **THEN** the installer downloads and verifies the release again, atomically replaces the binary, desktop entry, and icon, and reports that Cartapacio was updated successfully

#### Scenario: Failed reinstall preserves existing files
- **WHEN** an unchanged-version reinstall fails during dependency installation, download, checksum verification, or archive validation
- **THEN** the installer exits non-zero and leaves the existing installation files untouched

### Requirement: Changelog
The repository MUST maintain a `CHANGELOG.md` following the Keep a Changelog format and Semantic Versioning, with an `Unreleased` section and one dated section per published release, and `README.md` MUST link to it.

#### Scenario: Release history is documented
- **WHEN** a user reads `CHANGELOG.md`
- **THEN** it contains the Keep a Changelog introduction, an `Unreleased` section, dated sections for each published release, categorized changes, and comparison links for the repository releases

#### Scenario: Changelog is discoverable
- **WHEN** a user reads the release publishing instructions in `README.md`
- **THEN** the documentation links to `CHANGELOG.md` for the release history
