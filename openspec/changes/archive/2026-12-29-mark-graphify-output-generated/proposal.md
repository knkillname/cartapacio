# Proposal

## Why

GitHub's cached language statistics can still classify accidental or historical Graphify output as HTML. Marking `graphify-out/**` as generated in `.gitattributes` keeps generated graph artifacts out of language statistics even if they are ever tracked again.

## What Changes

- Add `graphify-out/** linguist-generated=true` to `.gitattributes`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Repository metadata safeguard only (`skip_specs: true`).

## Impact

- `.gitattributes`
