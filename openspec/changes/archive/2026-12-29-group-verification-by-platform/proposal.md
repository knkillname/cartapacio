# Proposal

## Why

The verification workflow currently exposes separate `deb`, `rpm`, and `rpm-fedora` jobs plus matrix-collapsed `macos`, which makes the Actions graph confusing: Debian and RPM appear unrelated, Windows has a direct card, and macOS appears only as a matrix group. Grouping verification by logical platform produces four clear jobs: `Verify`, `Linux`, `Windows`, and `MacOS`, while keeping every test and build enabled on every push.

## What Changes

- Consolidate `deb`, `rpm`, and `rpm-fedora` into one `linux` matrix job named **Linux** for `x86_64` (`ubuntu-26.04`) and `aarch64` (`ubuntu-26.04-arm`). It builds the Linux tarball, `.deb`, and `.rpm`; validates tarball/deb/rpm artifacts; runs Fedora 43 RPM install/launch/reinstall/remove validation in Docker; and uploads `deb-dry-run-<arch>` and `rpm-dry-run-<arch>` artifacts.
- Name the strict-test job **Verify**, the Windows job **Windows**, and the existing macOS arm64/x64 matrix job **MacOS**.
- Remove all opt-in job gates and keep Electron E2E/coverage/package builds enabled on every push/PR/dispatch/release call.
- Update workflow contract tests, specs, documentation, changelog, and masterplan.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-readiness`: verification workflow uses four named platform jobs (`Verify`, `Linux`, `Windows`, `MacOS`) with Linux packaging and Fedora validation unified in the Linux matrix job.
- `debian-packaging`: Debian dry-run build/validation/upload now runs inside the Linux verification matrix job for both supported architectures.

## Impact

- `.github/workflows/verify.yml`
- Workflow contract tests for release readiness, RPM packaging, and development environment.
- Specs, docs, changelog, and local masterplan checklist.
