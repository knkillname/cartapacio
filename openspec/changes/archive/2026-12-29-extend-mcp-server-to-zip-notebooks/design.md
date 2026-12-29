# Design

## Context

OS-49 made `.zip` notebooks first-class workspaces through the shared workspace storage factory (`workspace-storage.ts`), `ZipStorageAdapter`, and `NotebookService` with cooperative sidecar writer locks. The MCP server already delegates all notebook behavior to `NotebookService` through `McpRuntime`, but `AuthorizedRoots` validates only directories and performs folder-specific `realpath`/symlink checks on relative paths, while startup/cleanup assumes no archive locks need lifecycle management. This change extends the same runtime to archive roots without duplicating storage semantics.

## Goals / Non-Goals

**Goals:**

- Accept valid `.zip` notebook files as authorized MCP roots alongside folders, with strict archive validation at startup.
- Reuse `NotebookService` and the workspace storage factory for all MCP archive reads/writes/Trash/config/jobs.
- Coordinate the cooperative sidecar writer lock with desktop and other MCP processes, releasing it on shutdown and failed startup.
- Preserve folder behavior, the shared MCP catalog/OpenMCP description (no new tools needed), and no network/GUI-state access.

**Non-Goals:**

- New MCP tools or schema changes for archive-only behavior.
- OS-wide `.zip` associations or MCP ownership of desktop UI.
- Encryption support, optimistic merging, or concurrent writer sessions on the same archive.
- GUI recents/last-notebook updates from MCP.

## Decisions

### 1. Archive-aware root validation with shared archive codec

`AuthorizedRoot` gains `kind: 'folder' | 'archive'`. `validateRoot` keeps folder checks unchanged and adds a `.zip` branch that rejects hidden/symlinked/missing paths, verifies the canonical path is a regular file, validates the archive with the shared strict ZIP codec (`readZipArchive`), and derives the display name from the filename stem via `workspaceDisplayName`. Malformed, encrypted, unsafe, or unsupported archives fail startup with `McpError('invalid-root', ...)` and no archive writes.

Relative-path authorization remains syntactic for archives (`asRelPath` rejects absolute, traversal, hidden, backslash, NUL paths) because archive entries are already validated by the codec and cannot contain symlinks; folder roots keep realpath/symlink component checks. `resolveRelative` returns `absolute: string | null`, where archives return `null` because there is no single OS file inside the archive.

### 2. Reuse `NotebookService` and workspace factory for all archive operations

`McpRuntime.start` registers roots, initializes the headless `NotebookService`, and opens each root with `service.openNotebookPath(root.root, 'open')`. Archive roots therefore use `openArchiveWorkspace` (locking the archive and constructing `ZipStorageAdapter` + `TrashStore`) and the same scan/search/task/resource/page/config/Trash paths as the desktop app. `McpRuntime` records no GUI state because it constructs the service with `persistGuiState: false`; archive opens should not install GUI watchers in that headless mode. All existing runtime methods remain storage-agnostic.

```mermaid
classDiagram
  class AuthorizedRoots {
    +add(path) AuthorizedRoot
    +require(id) AuthorizedRoot
    +resolveRelative(id, path) ResolvedPath
  }
  class AuthorizedRoot {
    +workspaceId: string
    +root: string
    +name: string
    +kind: folder|archive
  }
  class McpRuntime {
    +start(paths)
    +close()
    +readPage(...)
    +updatePage(...)
    +listTrash(...)
    +updateNotebookConfig(...)
  }
  class NotebookService {
    +openNotebookPath(path)
    +close(workspace)
  }
  class WorkspaceFactory {
    +openFolderWorkspace()
    +openArchiveWorkspace()
    +createArchiveWorkspace()
  }
  class ZipStorageAdapter {
    +runTransaction()
    +close()
  }
  McpRuntime --> AuthorizedRoots
  McpRuntime --> NotebookService
  NotebookService --> WorkspaceFactory
  WorkspaceFactory --> ZipStorageAdapter
  AuthorizedRoots --> AuthorizedRoot
```

### 3. Cooperative archive lock lifecycle and strict conflicts

Opening an archive through `NotebookService` acquires the hidden sidecar writer lock; a desktop app or another MCP process holding the lock causes startup to fail cleanly (`invalid-root`) without modifying the archive. `McpRuntime.close()` disposes every active workspace through `NotebookService.close()` so locks are released, and `runtime.start` rolls back already-opened workspaces if a later root fails. The MCP CLI close path (stdin EOF, `SIGINT`, `SIGTERM`) calls `runtime.close()`. Stale locks after a crash remain recoverable by the adapter's dead-PID/lease recovery.

Archive writes use the service's grouped transactions and pre-commit fingerprint checks, so external replacements while MCP is open cause a structured conflict rather than silent overwrite. Headless MCP does not install the GUI archive polling watcher; conflicts are enforced at commit time.

## Risks / Trade-offs

- [Archive read-only calls create a transient sidecar lock] → Document that the lock is cooperative coordination outside the archive; archive entries and app state remain unchanged and the lock is removed on clean shutdown.
- [MCP long-running process holds a lock blocking desktop] → Expected single-writer behavior; clear startup diagnostic and clean EOF/signal release; stale recovery covers crashes.
- [MCP folder behavior regression] → Keep folder validation/runtime paths unchanged and run all existing MCP suites.
- [Archive strict validation duplicates parsing at startup then open] → Reuse shared `readZipArchive` for validation and `openArchiveWorkspace` for opening; acceptable startup cost and avoids duplicating ZIP logic.

## Migration Plan

1. Extend `AuthorizedRoots` validation/resolution for `.zip` roots and add `kind` awareness.
2. Update `McpRuntime` startup/rollback/close and headless archive watcher behavior; update CLI shutdown wiring.
3. Add MCP archive tests for roots, read/write/conflict/Trash/config/locks/stdio and update documentation/spec parity.
4. Run strict verification, archive the change, and commit.
