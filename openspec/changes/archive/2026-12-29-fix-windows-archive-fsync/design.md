# Design

## Context

On Windows, `fsyncSync` on a file descriptor opened with `'r'` raises `EPERM`. `NodeStorageAdapter` already reopens temp files with `'r+'` before fsync, but the ZIP adapter and folder Trash area still used `'r'`. This caused archive commits, folder-local Trash writes, MCP Trash operations, and resource deletes to fail across the Windows verification job. Additional Windows failures were test assumptions (POSIX modes, symlink creation, manual `/` basename extraction).

## Decisions

- Use `openSync(temporary, 'r+')` before `fsyncSync` in `ZipStorageAdapter.commit` and `FolderTrashArea.writeAtomic`, matching the proven `NodeStorageAdapter` pattern.
- Keep strict fsync semantics (propagate real failures) while ensuring the descriptor is writable on Windows.
- Guard POSIX permission assertions/symlink fixtures on non-Windows and use `basename()` in the MCP archive test lock helper.
- Extend the Windows workflow contract test to require `openSync(temporary, 'r+')` in both adapters.

```mermaid
classDiagram
  class TempWriter {
    +writeFileSync(temp, bytes)
    +openSync(temp, 'r+')
    +fsyncSync(fd)
    +renameSync(temp, target)
  }
  class ZipStorageAdapter
  class FolderTrashArea
  class NodeStorageAdapter
  ZipStorageAdapter --> TempWriter
  FolderTrashArea --> TempWriter
  NodeStorageAdapter --> TempWriter
```

The shared writable-fsync pattern is **DRY** and **KISS** and keeps cross-platform behavior consistent.

## Risks / Trade-offs

- [Opening temporary files `r+` slightly broadens permissions for the transient temp file] → Temp files are already created in the target directory and atomically renamed/removed; this matches the existing Node storage write path and is required on Windows.
- [Windows CI cannot be reproduced locally] → Contract assertions plus guarded tests reduce platform assumptions; verify next GitHub Actions Windows run.
