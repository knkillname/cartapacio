# Tasks

## 1. Implement user-local AppArmor integration

- [x] 1.1 Update `install/install-linux.sh` to detect AppArmor userns restrictions, generate/install/reload a per-user profile with interactive `sudo`, skip matches/non-interactive runs, and warn on failure.
- [x] 1.2 Add installer regression tests for interactive profile install, idempotent reuse, non-interactive skip, and failure warning; update gettext POT/PO catalogs with translations.

## 2. Documentation, verification, and refactor

- [x] 2.1 Update `CHANGELOG.md`, `README.md`, `docs/installation.md`, `docs/development.md`, `docs/development/spec-parity.md`, `openspec/specs/release-installer/spec.md`, and `openspec/coverage.yaml`; refresh timestamps.
- [x] 2.2 Run strict verification, E2E, and scenario coverage; refactor installer profile/test helpers where sensible, resolve every OpenSpec verify-change finding, archive, commit, and push to `main`.
