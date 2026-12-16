# Proposal

## Why

Cartapacio now publishes tagged releases, so users and contributors need a standard, human-readable release history. In addition, rerunning the install command must always repair the installed files even when the requested release version matches the installed version, because a local installation can be damaged, incomplete, or stale in ways the version alone does not reveal.

## What Changes

- Add `CHANGELOG.md` following the Keep a Changelog format with Semantic Versioning release sections for `0.1.0`, `0.1.1`, and an `Unreleased` section.
- Link the changelog from `README.md`.
- Clarify and guarantee that `install.sh` replaces the binary, desktop entry, and icon on every run, including when the same release version is already installed, so rerunning repairs damaged or partial installations.
- Extend the installer specification and documentation to cover same-version reinstallation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-installer`: rerunning the installer with an unchanged version must still reinstall installed artifacts, and the repository must maintain a Keep a Changelog history.

## Impact

- Adds `CHANGELOG.md` and updates `README.md`, `install.sh` documentation comments, and the `release-installer` specification.
- No Rust source, release workflow, or archive format changes.

## Design overview

```mermaid
flowchart LR
  User["User reruns install command"] --> Verify["Download + verify requested release"]
  Verify --> Detect{"Existing installation?"}
  Detect -->|"yes, same or different version"| Replace["Atomically replace binary, launcher, icon"]
  Detect -->|"no"| Replace
  Replace --> Report["Report updated/installed"]
  Release["Tagged release"] --> Changelog["CHANGELOG.md version section"]
```
