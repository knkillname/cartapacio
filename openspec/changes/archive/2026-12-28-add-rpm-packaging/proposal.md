# Proposal

## Why

Cartapacio publishes Ubuntu tarballs and Debian packages, but users on Fedora, RHEL, and other RPM-based distributions cannot install it with their native package manager. The Electron bundle and deterministic release staging already exist, so a native RPM package can reuse them without changing the application or its Markdown storage formats.

## What Changes

- Add a reusable `scripts/build-rpm.sh` and `packaging/rpm/cartapacio.spec` that convert the staged Electron release tree into a native RPM for `x86_64` and `aarch64` using `rpmbuild`, writing artifacts and SHA-256 checksums only to an explicit ignored output directory.
- Produce RPM metadata from `package.json`, rely on automatic ELF dependency generation for Electron runtime libraries, declare `nodejs` for `cartapacio-mcp`, and install the same launchers, bundle, desktop entry, icon, compiled locale catalogs, and `LICENSE`. Use an RPM-compatible library directory resolution and `%post` sandbox permissions without copying Debian package names, `md5sums`, or the AppArmor profile.
- Extend release packaging and the release workflow to build, validate, and publish `cartapacio-<version>-1.<arch>.rpm` plus `.sha256` for `x86_64` and `aarch64` as downloadable GitHub Release assets, and to fail publication when an RPM is missing or invalid. No DNF/Zypper repository or store publication is planned; users install the downloaded RPM directly.
- Add an unsigned build-artifact dry run for push, pull-request, and `workflow_dispatch` verification jobs so maintainers can download the built RPM and validation logs from GitHub Actions without creating a release tag.
- Verify RPM packages structurally on Ubuntu 26.04 with fixture Electron trees and `rpmbuild`/`rpm` tooling, and verify real installation, launch under Xvfb, upgrade/reinstall, and uninstall preserving user data in a Fedora validation container in CI.
- Document direct GitHub RPM download/installation (for example `sudo dnf install ./cartapacio-<version>-1.<arch>.rpm`), prerequisites, release assets, and the local-versus-CI validation boundary.

## Capabilities

### New Capabilities

- `rpm-packaging`: native RPM build script, package metadata/dependencies/layout/scriptlets, Fedora runtime validation, and release publication integration for `x86_64` and `aarch64`.

### Modified Capabilities

- `development-environment`: provide RPM packaging tools for Ubuntu-side structural tests and a Fedora validation environment for real RPM installation and launch checks in CI.

## Impact

- Packaging: `scripts/build-rpm.sh`, `packaging/rpm/cartapacio.spec`, `scripts/package-release.sh`, and RPM-specific launcher path handling if needed.
- Workflows and tests: `.github/workflows/verify.yml`, `.github/workflows/release.yml`, fixture-based RPM tests on Ubuntu, and Fedora validation container checks.
- Documentation and coverage: `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/home.md`, `README.md`, and `openspec/coverage.yaml` scenario links after implementation.
- No changes to note formats, XDG persistence, application runtime security policy, or the existing Debian package behavior.
