# Proposal

## Why

Cartapacio now supports live-editable single-file `.zip` notebook workspaces, but the local stdio MCP server still rejects archive files as authorized roots and assumes every workspace is a filesystem directory. Users need the same authorized MCP tool surface for `.zip` notebooks while preserving archive safety, cooperative writer locking, strict external-change conflicts, and notebook-scoped Trash/config semantics.

## What Changes

- Allow repeatable `--notebook <path>` arguments to name either an existing notebook folder or a valid `.zip` notebook file, validating archives strictly and rejecting malformed, encrypted, unsafe, hidden, symlinked, or locked roots at startup.
- Open authorized archives through the shared workspace storage factory and `NotebookService` so MCP reads, page mutations, search, tasks, metadata, resources, journal, productivity, Trash, and configuration operate on archive entries without duplicating storage logic.
- Hold the archive cooperative sidecar writer lock while an MCP workspace is active, reject a second writer or desktop-conflicting open, release the lock on clean shutdown/EOF or failed startup, and surface strict conflict errors instead of overwriting external archive replacements.
- Keep active/inactive `trash` plugin behavior, format-preserving `cartapacio.toml` updates, and hidden `.cartapacio/trash/` entries inside the archive; no OS-wide `.zip` associations, no GUI state writes, and no network access.
- Update the `mcp-server` capability spec, focused MCP archive tests, and documentation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-server`: authorized roots and all tool/resource behavior accept valid `.zip` notebook files as well as folders, with archive-scoped path validation, strict startup validation, cooperative sidecar locking lifecycle, strict conflict handling, and archive-internal Trash/config semantics.

## Impact

- MCP runtime and root validation: `src/mcp/roots.ts`, `src/mcp/runtime.ts`, `src/mcp/index.ts`, `src/mcp/cli.ts`.
- Host integration: reuse `workspace-storage.ts` factory and archive lock behavior through `NotebookService`, including headless workspace cleanup and lock release.
- Tests and docs: add MCP archive root/runtime/stdio/lock/conflict/Trash/config coverage, update MCP catalog/OpenMCP checks if needed, refresh documentation and spec parity.
