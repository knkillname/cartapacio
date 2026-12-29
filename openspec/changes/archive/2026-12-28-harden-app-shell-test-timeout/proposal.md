# Proposal

## Why

The GitHub Actions Verify workflow timed out on `tests/docs-scenarios-app-shell.test.ts` while `dpkg-shlibdeps` inspected the packaged Node binary under parallel Vitest contention. The same test completes quickly locally, so the fixed 30-second default timeout is brittle on slower hosted runners.

## What Changes

- Give the packaged Electron dynamic-library dependency test an explicit 120-second timeout so slower CI hosts can finish the `dpkg-shlibdeps` probe without failing the verification gate.
- Keep the existing production dependency assertion and verification behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is a CI test-timeout hardening change only.

## Impact

- Tests: `tests/docs-scenarios-app-shell.test.ts`.
