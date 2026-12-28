# Tasks

## 1. Specification and scenario cleanup

- [x] 1.1 Rewrite Rust/GTK4 terminology and stale requirements in the delta specs for `app-shell`, `code-documentation`, `release-installer`, `markdown-capabilities`, `development-environment`, and `debian-packaging`; verify `openspec validate remove-rust-legacy --strict` and `openspec validate --all --strict` pass.
- [x] 1.2 Remove the four automatic GTK4/libadwaita runtime dependency scenarios from `release-installer`, sync affected main-spec purpose/requirement text, and update `openspec/coverage.yaml`, scenario coverage counts, and baseline documentation; verify `npm run check:scenarios:links` passes with no unknown scenario references.

## 2. Installer, packaging, and environment cleanup

- [x] 2.1 Remove the GTK4/libadwaita runtime library check, `--no-install-deps` option, related messages, and dead helper functions from `install.sh`; verify `bash -n install.sh` and release packaging installer tests pass.
- [x] 2.2 Remove `libgtk-4-1` and `libadwaita-1-0` from `scripts/build-deb.sh`, `.devcontainer/Dockerfile`, and `.github/workflows/*.yml`, declare `libgtk-3-0t64` for Electron, and update release packaging/readiness tests; verify targeted tests and the release packaging fixture pass.
- [x] 2.3 Remove obsolete installer strings from `po/cartapacio.pot` and every shipped `po/*/LC_MESSAGES/cartapacio.po`, update the help text translation, and verify `bash scripts/i18n.sh check` and i18n tests pass.

## 3. Migration artifacts and fixtures

- [x] 3.1 Delete `tests/fixtures/rust-test-inventory.json` and `scripts/capture-fixtures.mjs`, remove their assertions from `tests/fixtures.test.ts`, and update the sample fixture note text to the current Electron/Vue/TypeScript stack; verify fixture and note tests pass.
- [x] 3.2 Update installation, API documentation, scenario coverage, spec parity, README, and changelog notes to remove legacy GTK4/libadwaita or Rust instructions and refresh `updated` timestamps; verify `npm test -- tests/docs.test.ts tests/spec-parity.test.ts` passes.

## 4. Verification and refactoring

- [x] 4.1 Refactor the changed installer, packaging, and test code to remove now-unused helpers/variables and simplify dependency declarations without altering specified behavior; verify `bash scripts/verify.sh`, `openspec validate --all --strict`, and `npm run check:scenarios` pass.
- [x] 4.2 Update the final documentation notebook checks and archive the change after strict verification; verify `openspec validate --all --strict` still passes with no active changes.

## Workflow follow-up

- Archive `remove-rust-legacy` into the main specs and run strict validation after verification.
- Re-run the full scenario coverage gate after archiving and update the measured baseline documentation if needed.
