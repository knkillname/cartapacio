# Spec Delta

## ADDED Requirements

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
- **WHEN** a user reads the Quick Start section of `README.md`
- **THEN** the documentation states that rerunning the install command updates an existing installation while preserving notebooks and preferences
