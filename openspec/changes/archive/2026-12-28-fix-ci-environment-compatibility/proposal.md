# Proposal

## Why

The GitHub Actions verify job failed on a clean Ubuntu 26.04 runner with two environment-sensitive test failures: the Electron dependency check rejected lazy-download log lines in stdout, and the `dpkg-shlibdeps` integration check used `/bin/true`, whose dynamic-linking behavior differs from the local development environment. Fresh CI installs also do not download the Electron binary during `npm ci` with Electron 45's lazy installer, which can leave E2E and release packaging without the runtime binary.

## What Changes

- Make the Electron dependency test resolve the executable path from the final output line and pre-download the Electron runtime explicitly in CI after `npm ci` so verification, E2E, and release packaging reliably have the binary.
- Make the `dpkg-shlibdeps` packaging test use the current Node executable as a guaranteed dynamically linked ELF fixture and make `scripts/build-deb.sh` resilient to missing symbols with `--ignore-missing-info`, preserving dependency merging behavior.
- Run focused tests plus the full verification gate, update task tracking, archive the change, and commit the fix.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is CI/environment test robustness and workflow reliability only.

## Impact

- Tests: `tests/unit-core/scenario-install-development-environment.test.ts`, `tests/docs-scenarios-app-shell.test.ts`.
- Tooling/CI: `scripts/build-deb.sh`, `.github/workflows/verify.yml`, `.github/workflows/release.yml`.
