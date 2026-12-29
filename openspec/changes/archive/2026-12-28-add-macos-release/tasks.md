# Tasks

## 1. macOS host parity

- [x] 1.1 Replace renderer path string interpolation with a `pathToFileURL` helper, add a pure macOS `open-file` folder queue for pre-ready and post-ready events, and preserve single-instance/activate/close behavior; verify with injected-platform unit tests covering valid, hidden, symlink, and non-directory paths.
- [x] 1.2 Extend the locale adapter to accept injected macOS/Electron app locale and preferred languages, resolve packaged `resources/locale` catalogs without `LANG`, and verify tests with mocked Electron values and existing Linux locale tests still passing.
- [x] 1.3 Guard Linux-only Debian/installer tests explicitly for non-Linux runners and add a platform-neutral verification command/script used by macOS CI; verify `bash scripts/verify.sh` on Ubuntu remains green and the macOS test selection has no unintended skipped failures.

## 2. macOS app bundle staging, ZIP packaging, and installer

- [x] 2.1 Add the cross-platform `Cartapacio.app` staging script, `Info.plist` template, hardened-runtime entitlements template, `.icns` icon input, locale/resource bundling, and `cartapacio-mcp` wrapper; verify fixture staging tests on Ubuntu assert executable/identity/version/icon/resources/locales/license/MCP layout without invoking macOS tools.
- [x] 2.2 Add macOS native finalization scripts for ad-hoc/Developer ID signing, notarization/stapling, verification, and ZIP creation, with fake-tool orchestration tests runnable on Ubuntu; verify command arguments, secret redaction, missing-credential failure, and no DMG dependency.
- [x] 2.3 Add `install-macos.sh` with architecture detection, GitHub release ZIP/checksum download, SHA-256 and signature/notarization verification, `--version`/`--prefix`/`--no-modify-path`, atomic app replacement, same-version reinstall, and user-data-preserving updates; verify shell logic with stub tools/downloads on Ubuntu and document its real macOS verification command.
- [x] 2.4 Add macOS arm64 and x64 CI jobs to `.github/workflows/verify.yml` that build, run cross-platform tests and Electron E2E, build/sign/notarize the ZIP package, and smoke-test the installer/update path on macOS; run them on push, pull-request, and manual `workflow_dispatch` (unsigned/ad-hoc when secrets are absent) and upload the built ZIPs, checksums, and validation logs with `actions/upload-artifact` without creating a release; verify workflow contract tests and record the expected macOS runner command results in CI.

## 3. Release workflow and publication

- [x] 3.1 Extend `.github/workflows/release.yml` with the macOS matrix, signed/notarized tag path, fail-closed secret checks, ZIP/checksum validation, and `Cartapacio-<version>-<arch>.zip` publication; verify workflow tests for asset names, signing guards, and release gating.
- [x] 3.2 Add release/installer workflow tests/fixtures for missing-secret failure, checksum/signature failure leaving an existing install, missing/invalid macOS ZIP failure, and complete asset-set publication; keep existing Linux/Debian release tests guarded on non-Linux and verify `npm run test:e2e` on Ubuntu plus workflow contract tests.

## 4. Documentation and refactor

- [x] 4.1 Update `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, and `docs/development/manual-ui-verification.md` with macOS direct GitHub download, one-line bash install/update command, signing/notarization secrets, local Ubuntu limits, and host manual checks, including how to download unsigned/ad-hoc artifacts from push/PR/manual CI dry runs; refresh `updated` timestamps and relative links, update `README.md`/documentation landing pages where relevant, update `openspec/coverage.yaml` scenario links, and verify `tests/docs.test.ts`, `tests/spec-parity.test.ts`, `scripts/i18n.sh check`, and `npm run check:scenarios:links`.
- [x] 4.2 Refactor the changed host URL/open-file/locale helpers, macOS packaging scripts, and installer script for clarity and reuse without changing specified behavior, keep every source file at or below 1,000 lines with overviews/TSDoc, then run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit it.
