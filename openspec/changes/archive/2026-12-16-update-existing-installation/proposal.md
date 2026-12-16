# Proposal

## Why

Running the one-line install command again currently overwrites the installed application files without recognizing that Cartapacio is already present. Users upgrading Cartapacio need the same command to work as an explicit in-place update that clearly reports the result and keeps notebooks, preferences, and shell configuration intact.

## What Changes

- Detect an existing Cartapacio installation under the selected prefix before replacing files.
- Reuse the verified release download path to atomically replace the binary, desktop entry, and icon, reporting whether Cartapacio was installed or updated.
- Preserve user data, preferences, and the idempotent PATH block when updating; leave the existing installation untouched if dependency installation, download, or checksum verification fails.
- Document in `README.md` that rerunning the install command updates an existing installation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-installer`: rerunning the installer against an existing prefix updates Cartapacio in place and reports the update while preserving user data and previous files on failure.

## Impact

- Updates `install.sh` and `README.md`.
- Adds a `release-installer` spec delta; no Rust source, release archive format, or workflow changes.
- Previously installed binaries, desktop entries, and icons are replaced atomically during an update.

## Design overview

```mermaid
flowchart LR
  Start["install.sh"] --> Deps["Check runtime dependencies"]
  Deps --> Download["Download + verify release"]
  Download --> Detect{"Existing install in prefix?"}
  Detect -->|"no"| Install["Install files atomically"]
  Detect -->|"yes"| Update["Update files atomically"]
  Install --> Report["Report installed"]
  Update --> ReportUpdate["Report updated"]
```
