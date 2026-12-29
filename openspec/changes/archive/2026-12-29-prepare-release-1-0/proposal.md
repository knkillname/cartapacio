# Proposal

## Why

Cartapacio has completed its planned 1.0.0 features and fixes and is ready to publish the next release. The changelog still leaves recent features under `[Unreleased]`, the dated `1.0.0` section is stale, and the release workflow currently requires paid macOS notarization and Windows code-signing credentials. This is a personal project with no immediate audience, so 1.0 should ship without paid signing credentials while clearly disclosing the resulting macOS Gatekeeper and Windows SmartScreen warnings.

## What Changes

- Consolidate all `[Unreleased]` entries into a user-readable `## [1.0.0] - 2026-12-29` changelog section with complete features, breaking changes, and fixes, avoiding internal implementation details.
- Switch official tag releases to macOS ad-hoc signing and unsigned Windows builds: remove signing-secret requirements from `release.yml`, keep macOS `codesign` verification, update both one-line installers to verify checksums/archive safety and print Gatekeeper/SmartScreen approval guidance, and include that warning in release notes generated from `CHANGELOG.md`.
- Update macOS/Windows release specifications, coverage mappings, tests, README, installation/development docs, manual verification guidance, and the release checklist to describe the intentional personal-project unsigned distribution.
- Validate release metadata, run full strict verification, E2E, and scenario coverage on the release commit, then tag `v1.0.0` and monitor publication.

## Capabilities

### Modified Capabilities

- `macos-release`: ad-hoc signing without signing/notarization credentials, ad-hoc signature verification in the installer, Gatekeeper approval disclosure, updated release assets/publication and CI expectations.
- `windows-release`: unsigned release builds without Authenticode credentials, checksum/archive verification in the installer, SmartScreen approval disclosure, updated release assets/publication and CI expectations.

## Impact

- `.github/workflows/release.yml`, `install/install-macos.sh`, `install/install-windows.ps1`, `scripts/release/macos/macos-ci-smoke.sh`, `scripts/release/windows/windows-smoke.ps1`
- `CHANGELOG.md`, `README.md`, `docs/installation.md`, `docs/home.md`, development docs and release checklist
- `openspec/specs/{macos-release,windows-release}/spec.md`, `openspec/coverage.yaml`, and related tests
- Release tag `v1.0.0` and GitHub Release publication.
