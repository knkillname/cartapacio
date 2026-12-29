# Spec Delta

## MODIFIED Requirements

### Requirement: macOS one-line installer
The repository MUST provide `install/install-macos.sh` at a stable raw GitHub URL that installs Cartapacio from GitHub Releases with a bash command, detects arm64 or x64, downloads the matching ZIP and `.sha256`, verifies the checksum and app signature/notarization, and installs `Cartapacio.app` under `~/Applications` or a custom `--prefix` plus a `cartapacio-mcp` launcher.

#### Scenario: Latest release installs with one bash command
- **WHEN** a user on macOS runs the documented `curl` or `wget` command piped to `bash`
- **THEN** the script downloads the matching architecture ZIP and checksum from the latest GitHub Release, verifies them and the signed/notarized app, and installs `Cartapacio.app` and the MCP launcher without requiring a Mac App Store or preinstalled Cartapacio

#### Scenario: Pinned version and custom prefix work
- **WHEN** the user passes `--version <version>` or `--prefix <dir>` after `bash -s --`
- **THEN** the script downloads assets from that release tag and installs the app and MCP launcher under the requested prefix instead of the defaults

#### Scenario: Checksum or signature failure aborts installation
- **WHEN** the downloaded archive does not match its published SHA-256, is missing a checksum, or fails signature/notarization verification
- **THEN** the script exits non-zero and leaves any previously installed app and user files untouched

### Requirement: macOS in-place updates and reinstall
Rerunning `install/install-macos.sh` MUST update or reinstall an existing Cartapacio installation atomically for the latest or requested version, keep at most one PATH block when `--no-modify-path` is not passed, and preserve notebooks, preferences, window state, and Trash outside the application bundle.

#### Scenario: Rerunning the installer updates or repairs the app
- **WHEN** a user reruns the install command for a newer or identical version, including when the installed app is damaged or incomplete
- **THEN** the script verifies the release again, atomically replaces `Cartapacio.app` and the MCP launcher, and reports success while preserving user notebooks, preferences, state, and Trash

#### Scenario: Failed update leaves previous installation untouched
- **WHEN** an update fails during download, checksum verification, signature/notarization verification, or archive validation
- **THEN** the script exits non-zero before replacing the existing app or launcher and leaves the previous installation usable
