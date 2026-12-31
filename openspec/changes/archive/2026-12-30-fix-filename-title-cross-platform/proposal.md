# Proposal

## Why

CI failed on macOS when MCP materialized a pending page whose title slug differed from the existing filename only by letter case (`Pending` → `pending`). The case-insensitive filesystem rejected the rename as a self-collision. CI scenario coverage also referenced the previous test title for new note metadata.

## What Changes

- Keep existing filename casing when a title's escaped slug differs from the page base only by case, avoiding platform-dependent case-only renames on case-sensitive and case-insensitive filesystems.
- Preserve normal escaped-slug renames for meaningful title changes and materialize pending pages at their existing base when only casing differs.
- Fix the scenario coverage evidence title for the new note metadata test.
- Add regression coverage for case-only title commits and update OpenSpec coverage/parity metadata.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-management`: rename must keep existing filename casing when the new escaped slug differs only by case.

## Impact

- Core: `src/core/notebook/manage.ts`.
- MCP: `src/mcp/runtime.ts` pending materialization case comparison.
- Tests: `tests/electron/mcp-stdio.test.ts`, `tests/unit-core/scenario-nav-management-tasks.test.ts`, coverage manifest.
