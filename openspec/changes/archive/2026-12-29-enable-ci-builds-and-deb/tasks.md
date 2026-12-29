# Tasks

## 1. Enable all verification jobs and add Debian dry-run build

- [x] 1.1 Remove `vars.CARTAPACIO_ENABLE_RPM` and `vars.CARTAPACIO_ENABLE_MACOS` job gates from `rpm`, `rpm-fedora`, and `macos` in `.github/workflows/verify.yml`, and remove the conditional wrapper around Electron E2E in `verify`.
- [x] 1.2 Add a `deb` job on `ubuntu-26.04` that installs packaging/Electron dependencies, runs `scripts/release/linux/package-release.sh --arch x86_64 --output dist`, validates `.deb` checksum/control fields/`dpkg-deb --info`/required contents, and uploads `deb-dry-run-x86_64` with `.deb` and `.sha256`.

## 2. Contract tests and validation

- [x] 2.1 Add/update workflow contract tests asserting all verification jobs (`verify`, `deb`, `rpm`, `rpm-fedora`, `macos`, `windows`) have no job-level `if`, E2E runs unconditionally before coverage, and the Debian job uses Ubuntu 26.04, package-release, dpkg-deb validation, and the `deb-dry-run-x86_64` artifact.
- [x] 2.2 Validate the workflow YAML, run focused workflow/readiness tests, and run the full strict verification plus E2E/scenario coverage; build and validate a real Ubuntu 26.04 `.deb` locally with `package-release.sh`/`dpkg-deb`.

## 3. Documentation and refactor

- [x] 3.1 Update `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/spec-parity.md`, `README.md`, and `CHANGELOG.md` to describe all jobs running on every push/PR and the `deb-dry-run-x86_64` artifact, refreshing documentation `updated` timestamps; add `OS-53 · enable-ci-builds-and-deb` to `tmp/masterplan.md`.
- [x] 3.2 Refactor duplicated workflow fixture/validation assertions or YAML steps without changing behavior, resolve every OpenSpec verify-change finding, run `scripts/verify/verify.sh`, `npm run check:scenarios`, E2E, and `openspec validate --all --strict`, sync/archive the change, and commit/push.
