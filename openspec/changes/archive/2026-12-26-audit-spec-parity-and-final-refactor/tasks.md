# Tasks

## 1. Spec parity audit and release hardening

- [x] 1.1 Walk every adapted spec requirement/scenario, add parity audit page + validation test, and record manual/platform/macOS limitations.
- [x] 1.2 Fix audited packaging/runtime gaps (main dependency bundling, Debian md5sums/dpkg-shlibdeps/input validation/tests), add Playwright Electron E2E suite, and update devcontainer/CI tooling/session support.
- [x] 1.3 Complete release-checklist evidence and verify the local tag/asset dry run (metadata, tarball/.deb checksums, dpkg metadata/contents/md5sums, installer prefix install, packaged binary launch).

## 2. Documentation update

- [x] 2.1 Update verification, release checklist, platform spikes, development guide, and parity page with final evidence and limitations; refresh timestamps and validate docs/spec-parity tests.

## 3. Refactor

- [x] 3.1 Keep packaging helpers/tests and E2E configuration concise, then run format/lint/typecheck/tests/build/TypeDoc/OpenSpec/i18n via `scripts/verify.sh`, E2E under Xvfb, archive all changes, and confirm clean git state.
