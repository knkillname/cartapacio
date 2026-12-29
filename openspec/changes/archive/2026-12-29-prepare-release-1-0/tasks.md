# Tasks

## 1. Release preparation

- [x] 1.1 Consolidate the changelog into a user-readable `## [1.0.0] - 2026-12-29` section with complete 1.0 features, breaking changes, and fixes, keeping `[Unreleased]` and comparison links valid.
- [x] 1.2 Switch official releases to macOS ad-hoc signing and unsigned Windows ZIPs, remove signing-secret guards from `release.yml`, update installers/smokes with Gatekeeper and SmartScreen guidance, and generate release notes from the changelog plus build-verification warning.
- [x] 1.3 Update `macos-release` and `windows-release` specs/delta specs, coverage manifest mappings, workflow/installer tests, and assertions to match the unsigned personal-project release policy.

## 2. Documentation, verification, and publication

- [x] 2.1 Run `check-release-metadata.sh v1.0.0`, full `scripts/verify/verify.sh`, E2E under Xvfb, `npm run check:scenarios`, and workflow YAML/assertion checks; fix any failures.
- [x] 2.2 Update `README.md`, `docs/installation.md`, `docs/home.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/platform-spikes.md`, `docs/development/spec-parity.md`, `docs/development/manual-ui-verification.md`, and `docs/development/release-checklist.md` with user-facing unsigned/ad-hoc guidance and refresh `updated` timestamps.
- [x] 2.3 Refactor duplicated release guidance or test assertions where sensible, resolve every OpenSpec verify-change finding, archive the change, commit and push the release preparation, tag `v1.0.0`, and monitor the Release workflow to completion.
