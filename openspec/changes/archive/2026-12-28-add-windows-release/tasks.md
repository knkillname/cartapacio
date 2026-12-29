# Tasks

## 1. Windows host and filesystem parity

- [x] 1.1 Replace renderer path string interpolation with the shared `pathToFileURL` helper, inject Electron/Windows locale and preferred-language values into the locale adapter, and verify folder path opening from CLI/second-instance through injected-platform unit tests.
- [x] 1.2 Make `NodeStorageAdapter` capability-aware for Windows directory fsync, exclusive-create/hard-link fallback, atomic replace/conflict checks, symlink/junction containment, and case-insensitive collisions; verify pure/injected tests on Ubuntu and add Windows filesystem contract tests.
- [x] 1.3 Add Windows-specific guard conditions for Linux-only Debian/installer tests and a platform-neutral verification command/step, then verify `bash scripts/verify.sh` remains green on Ubuntu and `tests/docs-scenarios-app-shell.test.ts` workflow checks are updated.

## 2. Windows portable bundle and PowerShell installer

- [x] 2.1 Add the cross-platform Windows staging script, `.ico` application icon input, deterministic portable ZIP creation, and `cartapacio-mcp.cmd` Node.js 22+ launcher; verify Ubuntu fixture staging tests assert `Cartapacio.exe`, resources, locales, license, icon, and MCP wrapper layout without requiring Windows.
- [x] 2.2 Add `install-windows.ps1` with architecture/asset selection, GitHub release ZIP/checksum download, SHA-256 and Authenticode signature verification, `%LOCALAPPDATA%` or custom install directory, Start Menu/optional Desktop shortcuts, HKCU Explorer folder context-menu registration/removal, update/same-version reinstall, `-Uninstall`, and user-data preservation; verify static contract tests on Ubuntu and real behavior in the Windows CI job.
- [x] 2.3 Add the Windows x64 CI job to `.github/workflows/verify.yml` that builds, runs cross-platform tests and Electron E2E, builds and extracts the portable ZIP, runs PowerShell install/update/uninstall smoke checks, and uploads the unsigned ZIP, checksum, and validation logs with `actions/upload-artifact` on push, pull-request, and manual `workflow_dispatch` without creating a release; verify workflow contract tests pass.

## 3. Signing and release publication

- [x] 3.1 Add Authenticode signing orchestration with `signtool` and trusted timestamping for `Cartapacio.exe`, secret validation, signature verification, and fail-closed behavior; verify command construction and redaction with fake-tool/static tests on Ubuntu and an unsigned Windows CI build.
- [x] 3.2 Extend `.github/workflows/release.yml` with the Windows x64 ZIP/checksum build, validation, signing/signature gates, and publication gating; add workflow tests for missing/invalid asset, failed installer smoke, and missing-secret failures.

## 4. Documentation and refactor

- [x] 4.1 Update `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, and `docs/development/manual-ui-verification.md` with Windows direct GitHub download, one-line PowerShell install/update command, Node.js MCP requirement, signing secrets, local Ubuntu limits, and host manual checks, including how to download unsigned artifacts from push/PR/manual CI dry runs; refresh `updated` timestamps and relative links, update `docs/home.md`/`README.md` where relevant, update `openspec/coverage.yaml` scenario links, and verify `tests/docs.test.ts`, `tests/spec-parity.test.ts`, `scripts/i18n.sh check`, and `npm run check:scenarios:links`.
- [x] 4.2 Refactor the changed storage capability handling, locale/URL helpers, and Windows staging/PowerShell installer scripts for clarity and reuse without changing specified behavior, keep every source file below 1,000 lines with overviews/TSDoc, then run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit it.
