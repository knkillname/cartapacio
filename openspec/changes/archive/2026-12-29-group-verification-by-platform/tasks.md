# Tasks

## 1. Group workflow by platform

- [x] 1.1 Replace `deb`, `rpm`, and `rpm-fedora` jobs with a single `linux` matrix job named `Linux` that builds `package-release.sh` artifacts, validates tarball/deb/rpm, runs Fedora 43 Docker RPM validation, and uploads deb/rpm dry-run artifacts; name jobs `Verify`, `Linux`, `Windows`, and `MacOS` with all tests/builds enabled.
- [x] 1.2 Update workflow contract tests (release readiness, RPM packaging, development environment, macOS/Windows workflow tests as needed) for the four job keys/names, unified Linux matrix, combined validation steps, and absence of separate deb/rpm/rpm-fedora jobs.

## 2. Validation, documentation, and refactor

- [x] 2.1 Parse the workflow YAML, run focused workflow tests, full `scripts/verify/verify.sh`, and `npm run check:scenarios`; confirm local package build/validation instructions remain accurate.
- [x] 2.2 Update `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/spec-parity.md`, and `CHANGELOG.md` to describe the four named jobs and unified Linux matrix, refresh timestamps, and add `OS-54 · group-verification-by-platform` to `tmp/masterplan.md`.
- [x] 2.3 Refactor duplicated workflow/test assertions where sensible without altering behavior, resolve any OpenSpec verify-change finding, sync deltas to `release-readiness` and `debian-packaging`, run `openspec validate --all --strict`, archive, commit, and push.
