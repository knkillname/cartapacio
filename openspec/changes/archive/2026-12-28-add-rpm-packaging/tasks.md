# Tasks

## 1. RPM package builder and staging integration

- [x] 1.1 Add `packaging/rpm/cartapacio.spec` and `scripts/build-rpm.sh` using `rpmbuild` to package the staged release tree as `cartapacio-<version>-1.<arch>.rpm` with an explicit output directory and SHA-256 checksum; verify `bash -n` and a fixture build with `rpm -qp` metadata.
- [x] 1.2 Extend `scripts/package-release.sh` to pass the staged tree to the RPM builder for `x86_64` and `aarch64`, update launcher path resolution for `/usr/lib` and `/usr/lib64`, and verify the existing Debian/tarball fixture packaging test still passes.
- [x] 1.3 Add `tests/electron/rpm-packaging.test.ts` fixture tests that build an RPM with fake Electron bits and verify metadata, payload layout, dependency generation, scriptlets, payload extraction, checksum, unsupported-architecture rejection, and missing-staged-input rejection; run with Ubuntu `rpm`/`rpmbuild` tools.

## 2. CI verification and release publication

- [x] 2.1 Update `.github/workflows/verify.yml` to install Ubuntu RPM tools for structural tests and add a Fedora validation job that installs the built RPM with `dnf`, launches the packaged app under Xvfb with a fixture notebook, reinstalls/upgrades, and uninstalls while checking user data preservation; ensure push/pull-request/manual `workflow_dispatch` runs build the real RPM and upload the package plus checksum as a downloadable `actions/upload-artifact` workflow artifact without creating a release; verify workflow parsing tests and the CI job definition.
- [x] 2.2 Update `.github/workflows/release.yml` to build RPM assets for both architectures, validate archives and checksums with `rpm -qp`, run the Fedora smoke validation, include RPM assets in the complete release asset gate, and publish them; verify workflow contract tests and the release asset manifest assertions.
- [x] 2.3 Document direct GitHub RPM download and local-file installation (including `sudo dnf install ./cartapacio-<version>-1.<arch>.rpm`), prerequisites, release assets with no package repository, the local Ubuntu structural-versus-CI Fedora validation workflow, and how to download and inspect unsigned RPM artifacts from push/PR/manual CI dry runs in `docs/installation.md`, `docs/development.md`, `docs/development/verification.md`, and `docs/development/release-checklist.md`; update `docs/home.md` and `README.md` where relevant, refresh `updated` timestamps and relative links, and verify `tests/docs.test.ts` and `scripts/i18n.sh check`.

## 3. Final coverage and refactor

- [x] 3.1 Update `openspec/coverage.yaml` scenario links and titles for the new RPM requirements, run `npm run check:scenarios:links`, and confirm documentation examples and links remain valid; verify `bash scripts/verify.sh` and `openspec validate --all --strict`.
- [x] 3.2 Refactor the shared staging hooks, RPM specification templates, and packaging tests for clarity and reuse without changing specified behavior, keep every source file below 1,000 lines, then run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit it.
