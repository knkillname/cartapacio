# Design

## Context

`.github/workflows/verify.yml` is the reusable push/PR gate. It already runs the shared strict verification suite on Ubuntu 26.04 and enabled Windows CI, but the `rpm`, `rpm-fedora`, and `macos` jobs are gated behind `vars.CARTAPACIO_ENABLE_*`, and the E2E step is wrapped in a config-file check. The `rpm` job invokes `package-release.sh`, which also emits a `.deb`, but only validates/uploads the RPM. The user wants every push/PR to run all tests and builds and to produce an explicit Ubuntu 26.04 `.deb`.

## Goals / Non-Goals

**Goals:**

- Run all existing verification jobs (verify, rpm, rpm-fedora, macos, windows) on every trigger with no opt-in job gates.
- Run Electron E2E unconditionally in the main verify job.
- Add a first-class `deb` job on `ubuntu-26.04` that builds and validates the `.deb` and uploads `deb-dry-run-x86_64`.
- Add workflow contract tests and update docs/changelog/masterplan.

**Non-Goals:**

- Changing release publication behavior, package contents, or installer/runtime code.
- Adding Debian install/removal smoke on a real Ubuntu runner beyond structural `dpkg-deb` validation (hosted runner lacks a desktop session/root install step; release checklist retains install smoke).
- Adding new architectures to the Debian dry-run job beyond Ubuntu 26.04 x86_64 (release workflow still builds both architectures).

## Decisions

### Remove all job-level gates

Delete the `vars.CARTAPACIO_ENABLE_RPM`/`CARTAPACIO_ENABLE_MACOS` conditions and comments from `rpm`, `rpm-fedora`, and `macos`. They then run on every trigger (`push`, `pull_request`, `workflow_call`, `workflow_dispatch`) alongside `verify` and `windows`. Remove the `if [ -f config/playwright.config.ts ]` wrapper so E2E always runs under `xvfb-run`; it remains before `npm run check:scenarios` so coverage sees both reports.

### Dedicated Debian dry-run job

Add a `deb` job with `runs-on: ubuntu-26.04`:

1. Checkout and setup Node 24 with npm cache.
2. Install gettext, dpkg-dev, fakeroot, rpm, cpio, file, and Electron runtime libraries (same dependency set as the RPM job because `package-release.sh` builds the staging tree and invokes Debian/RPM builders).
3. `npm ci` and `node -e "require('electron')"`.
4. Build with `bash scripts/release/linux/package-release.sh --arch x86_64 --output dist`.
5. Validate `.deb` checksum, fields (`Package=cartapacio`, `Version` from `package.json`, `Architecture=amd64`), `dpkg-deb --info`, and required `--contents` paths (launchers, app bundle, desktop entry, icon, locale catalog, AppArmor profile, license).
6. Upload artifact `deb-dry-run-x86_64` with `dist/cartapacio_*.deb` and `.sha256`, `if-no-files-found: error`.

This uses the existing Linux packaging pipeline (DRY) and keeps the RPM job's existing contract/artifact name unchanged for compatibility.

### Tests and documentation

Add a workflow contract test parsing `verify.yml` to assert every job exists, no job defines `if`, E2E runs unconditionally, and the `deb` job targets `ubuntu-26.04`, invokes `package-release.sh --arch x86_64`, verifies with `dpkg-deb`, and uploads `deb-dry-run-x86_64`. Update `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/spec-parity.md`, README, and CHANGELOG.

```mermaid
classDiagram
  class VerifyWorkflow {
    +verify()
    +deb()
    +rpm()
    +rpm-fedora()
    +macos()
    +windows()
  }
  class VerifyJob {
    +strict suite
    +unconditional E2E
    +scenario coverage
  }
  class DebJob {
    +ubuntu-26.04 x86_64
    +package-release.sh
    +dpkg-deb validation
    +upload deb-dry-run-x86_64
  }
  class ExistingJobs {
    +rpm + Fedora
    +macOS arm64/x64
    +Windows x64
  }
  VerifyWorkflow --> VerifyJob
  VerifyWorkflow --> DebJob
  VerifyWorkflow --> ExistingJobs
  DebJob --> VerifyWorkflow : fails push on invalid package
```

The change follows **SOLID** by giving Debian dry-run validation its own job while reusing the packaging script, **DRY** by keeping one packaging pipeline and dependency setup pattern, and **KISS** by deleting opt-in gates and using straightforward `dpkg-deb` checks.

## Risks / Trade-offs

- [More jobs per push increase CI cost/time] → Required by the user to exercise all platform builds and tests on every push; `fail-fast: false` preserves full visibility.
- [macOS/RPM/Fedora jobs may fail on forks/PRs due to available hosted runners/tools] → All use GitHub-hosted runners and public apt/brew/docker tools already configured; no secrets are required for dry-run jobs.
- [Debian validation drift from release validation] → Reuse the same `package-release.sh` and `dpkg-deb` field/content checks as the release workflow, and test workflow contracts so they stay aligned.

## Migration Plan

1. Edit `.github/workflows/verify.yml` to remove gating `if`s/conditionals and add the `deb` job.
2. Add/update workflow and packaging contract tests; update docs/changelog/masterplan.
3. Run focused workflow tests, full strict verification, E2E, scenario coverage, and local Linux package/`.deb` build validation; archive and commit.
