# Proposal

## Why

OS-44 closes the implementation checklist by proving every adapted spec requirement/scenario has automated or explicitly recorded manual/platform evidence, completing release evidence, validating a real tag/asset dry run, and fixing release-blocking gaps found during the audit (Debian checksum/dependency metadata, packaged main-process runtime dependencies, Electron E2E coverage, and devcontainer tooling/session support).

## What Changes

- Add the spec parity audit page and TypeScript validation (`docs/development/spec-parity.md`, `tests/spec-parity.test.ts`) covering all 29 specifications / 271 requirements / 863 scenarios with per-spec automated evidence and explicit manual/platform limitations (Ubuntu host UI, locale host data, macOS development limitations, browser/Android conditional scope, hosted CI/package installation, devcontainer rebuild, TypeDoc documentation-coverage limitation).
- Final packaging/refactor pass: bundle main/preload runtime npm dependencies into the Electron Vite build so packaged `resources/app` works without `node_modules` (guarded by built-import test), generate `DEBIAN/md5sums` and computed `dpkg-shlibdeps` runtime dependencies in `build-deb.sh` while preserving fixture stubs, reject missing locale/license inputs, and test arm64 + missing-input rejection + packaged bundle runtime.
- Add Playwright Electron E2E configuration/smoke suite (`playwright.config.ts`, `tests/e2e/app.spec.ts`, build-then-run `test:e2e`) and update devcontainer/CI runtime libraries, `opencode` installation, Wayland/X11/runtime mounts, and software rendering.
- Complete release-checklist evidence from the local tag dry run (metadata guard, real Electron 45.8.2 tarball/.deb checksums, dpkg metadata/contents/md5sums, installer prefix install, packaged binary launch under Xvfb) and record macOS/manual limitations.

No spec-level behavior changes (`skip_specs: true`); audit fixes align implementation with existing adapted specs.
