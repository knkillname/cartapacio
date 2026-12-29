# Proposal

## Why

The 1.0.0 changelog described internal development fixes (Windows CI fsync, pipefail validation, resource-card overflow during development) instead of user-visible changes relative to the previous release, `v0.3.0`.

## What Changes

- Remove the development-only `Fixed` entries from `CHANGELOG.md`; 1.0.0 is a new desktop rewrite with no user-facing bug fixes relative to `v0.3.0`.
- Keep the `[Unreleased]` section valid and the dated `[1.0.0]` section, comparison links, and release metadata unchanged.
- Verify release metadata and changelog tests, then commit to `main` and update `v1.0.0` release notes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Documentation/release-notes correction only (`skip_specs: true`).

## Impact

- `CHANGELOG.md`
- Tag `v1.0.0` and GitHub Release notes.
