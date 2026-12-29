# Proposal

## Why

The `v1.0.0` Release workflow's Windows job failed because Chocolatey installs `msgfmt.exe` under `C:\Program Files\gettext-iconv\`, while the release workflow only searched Chocolatey paths when `msgfmt` was not yet on `PATH`. The reusable Verify workflow already uses broader fallback roots.

## What Changes

- Reuse the Verify workflow's `msgfmt.exe` discovery logic in `.github/workflows/release.yml` (PATH, `C:\Program Files\gettext-iconv`, `C:\Program Files (x86)\gettext-iconv`, and Chocolatey).
- Extend the Windows release-workflow contract test to require the `gettext-iconv` fallback root.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a Windows CI packaging reliability fix (`skip_specs: true`).

## Impact

- `.github/workflows/release.yml`
- `tests/electron/windows-release-workflows.test.ts`
- Re-run of the `v1.0.0` Release workflow.
