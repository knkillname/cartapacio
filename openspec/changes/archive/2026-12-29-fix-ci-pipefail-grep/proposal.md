# Proposal

## Why

The Linux verification job fails under `set -euo pipefail` because `tar -tzf ... | grep -qx ...` closes the pipe after the first match, causing `tar` to exit with a stdout write error. Release artifact validation has the same latent `| grep -q` pipeline pattern for large archives and package listings.

## What Changes

- Replace `grep -q`/`-qx` pipelines in `.github/workflows/verify.yml` and `.github/workflows/release.yml` with full-output `grep -F`/`-Fx` (or `-E`) redirected to `/dev/null`, avoiding early pipe closure/SIGPIPE while still failing when matches are absent.
- Remove the test workaround that disabled `pipefail` for release validation and run the actual validation script unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a CI script reliability bug fix (`skip_specs: true`).

## Impact

- `.github/workflows/verify.yml`, `.github/workflows/release.yml`
- `tests/electron/scenario-install-packaging.test.ts`, `CHANGELOG.md`
