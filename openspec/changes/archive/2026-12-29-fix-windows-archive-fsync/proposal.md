# Proposal

## Why

Windows GitHub Actions verification fails because archive commits and folder-local Trash writes open their temporary files read-only before `fsyncSync`, which raises `EPERM` on Windows. New archive tests also assumed POSIX permission modes, `/`-delimited test helper paths, and unprivileged symlink creation, causing unrelated Windows-only failures.

## What Changes

- Open temporary files with read-write mode (`r+`) before `fsyncSync` in `ZipStorageAdapter` and `FolderTrashArea`, matching `NodeStorageAdapter` and fixing Windows EPERM failures for archive commits, folder Trash, MCP Trash, and resource deletion.
- Guard POSIX mode/symlink test assumptions on Windows and build the MCP archive lock-path test helper with `basename`.
- Add a Windows workflow contract assertion that archive and folder-Trash fsync paths use `r+`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a cross-platform bug fix within existing Windows/archive behavior (`skip_specs: true`).

## Impact

- `src/electron/main/adapters/zip-storage.ts`
- `src/electron/main/adapters/folder-trash-area.ts`
- Archive/Trash/MCP/Windows tests and CHANGELOG.
