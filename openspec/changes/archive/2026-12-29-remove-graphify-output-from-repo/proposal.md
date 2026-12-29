# Proposal

## Why

`graphify-out/` is generated local tooling output (including a 2.58 MB `graph.html` visualization and caches), not application source or documentation. Versioning it bloats the repository and makes GitHub classify roughly 45% of the repository as HTML.

## What Changes

- Remove all tracked files under `graphify-out/` from Git while keeping the local directory for Graphify use.
- Add `graphify-out/` to `.gitignore` so regenerated output stays local.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Repository housekeeping only (`skip_specs: true`).

## Impact

- `.gitignore`
- Tracked `graphify-out/` removal; local ignored graph output remains available to Graphify.
