# Proposal

## Why

The push/PR verification workflow currently disables the RPM, Fedora RPM runtime validation, and macOS jobs behind repository variables and conditionally skips Electron E2E checks. It also builds `.deb` packages only as an unvalidated byproduct of the RPM job, so regressions in Ubuntu 26.04 Debian packaging are not surfaced as a first-class push check. Every push and pull request should run all tests and platform builds, including an explicit Debian package build and validation artifact.

## What Changes

- Remove the repository-variable `if` gates from `rpm`, `rpm-fedora`, and `macos` verification jobs so they run on every push, pull request, reusable verification call, and manual dispatch.
- Run Playwright Electron E2E in the main `verify` job unconditionally with Xvfb instead of checking whether the config file exists.
- Add a `deb` verification job on `ubuntu-26.04` that builds the Linux release assets with `scripts/release/linux/package-release.sh --arch x86_64`, validates the `.deb` checksum/control metadata/contents (`dpkg-deb --info`, fields, required files), and uploads `deb-dry-run-x86_64` with the `.deb` and `.sha256` artifact.
- Add workflow contract tests asserting all verification jobs are enabled, E2E/coverage ordering remains, and the Debian dry-run job builds/validates/uploads on Ubuntu 26.04.
- Update verification documentation, release checklist, README/changelog references, and refresh documentation timestamps.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-readiness`: verification workflow runs all test and platform build jobs on every push/PR without opt-in job gates, including E2E and a Debian `.deb` dry-run artifact.
- `debian-packaging`: CI builds, validates, and uploads a Debian package dry-run artifact on Ubuntu 26.04.

## Impact

- `.github/workflows/verify.yml` jobs and steps.
- Workflow contract tests under `tests/electron/` and coverage evidence titles if wording changes; documentation under `docs/`, `README.md`, `CHANGELOG.md`, and masterplan checklist.
- No runtime application code or persisted format changes.
