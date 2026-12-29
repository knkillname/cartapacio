# Design

## Context

See `proposal.md` - Why. The core is largely storage-agnostic through `StorageAdapter` and notebook-relative `RelPath`, but the host currently hardcodes directory storage in `NotebookService`, `createActiveWorkspace`, `job-core.ts`, `validateNotebookRoot`, asset protocol/opener real-path checks, the recursive directory watcher, and state/recents assumptions. The preceding change `add-per-notebook-trash-and-retention` introduces a single notebook-scoped `trash` plugin with a reserved hidden `.cartapacio/trash/` contract and memory-only Undo when disabled. The existing release ZIP helper is write-only packaging code and is not reused as a general archive library.

## Goals / Non-Goals

**Goals:**

- Make `.zip` notebooks a first-class live workspace behind the same core contracts as folder notebooks.
- Keep a standard ZIP file with strict root-level layout as the single source of truth with Zip64 read/write, full-rewrite atomic commits, raw-copy of unchanged entries, sidecar locking, strict conflict detection, and safe path handling.
- Generalize host workspace storage, jobs, watcher, assets/opener, HIG dialogs, CLI, state, and identity without duplicating notebook logic.
- Preserve folder notebook behavior and keep MCP directory-only in this change.

**Non-Goals:**

- Encryption or password prompt handling (deferred; encrypted entries are rejected in v1).
- OS-wide `.zip` associations or default-handler registration.
- MCP archive roots (owned by `extend-mcp-server-to-zip-notebooks`).
- Concurrent merge or optimistic rebase of external archive rewrites; conflicts are detected and surfaced, not auto-merged.
- Incremental append updates or periodic archive compaction; every mutation rewrites the full archive.
- Auto-unwrapping a ZIP whose notebook content is inside a single wrapper directory.
- Reusing or changing the release-packaging ZIP script.

## Decisions

### 1. Constrained ZIP codec with Zip64, store/deflate, and raw preservation

Implement a host-only ZIP container codec over `node:zlib` rather than adding a native dependency or invoking external `zip`/`unzip` tools. It will:

- Read local headers, central directory records, data descriptors, Zip64 extra fields/EOCD64 records, UTF-8 names, external attributes, and extended timestamps.
- Write standard ZIP archives with UTF-8 names, store/deflate entries, CRC32, known local sizes for generated entries, and Zip64 records whenever classic 32-bit offsets/sizes or 16-bit entry counts would overflow.
- Require notebook content (`cartapacio.toml`, pages, bundles, reserved `.cartapacio/`) at the archive root; a single wrapper directory from an external compressor is treated as an ordinary folder entry and is never auto-unwrapped.
- Validate names, duplicates, case-insensitive collisions, methods, encryption flags/extra fields, symlink/special modes, CRC, and sizes; reject the whole archive on any unsafe or unsupported entry without touching the file.
- Preserve valid unrecognized/unmanaged entries by copying their raw compressed payloads and central-directory metadata (method, extra fields, comment, attributes, timestamps), adjusting only offsets when rebuilding the central directory.
- Enforce per-entry, total-uncompressed, compression-ratio, and per-read `maxBytes` limits while extracting only requested entries. The v1 commit buffers the rebuilt archive in memory under those limits; streaming writes remain a future optimization, while full-archive rewrites are intentional for v1 and do not add a separate progress UI.

Alternative considered: call system `zip`/`unzip`. Rejected because packaging, platform behavior, process spawning, and error semantics vary and the app must not shell out for content I/O. Alternative considered: add a third-party ZIP dependency. Rejected for v1 to keep the Electron main and MCP bundles dependency-free and to control Zip64/path-safety behavior; a future encryption layer can wrap or extend this codec without changing the storage port.

### 2. Generalize workspace storage behind a factory and handle

Introduce host-level workspace descriptors and a storage factory module (`openFolderWorkspace`, `openArchiveWorkspace`, `createArchiveWorkspace`, `openJobStorage`) shared by GUI, jobs, watcher, asset protocol, opener, and Trash:

```mermaid
classDiagram
  class WorkspaceStorageFactory {
    +open(path, mode) WorkspaceHandle
  }
  class WorkspaceHandle {
    <<interface>>
    +descriptor
    +storage: StorageAdapter
    +trashArea: ReservedTrashArea
    +lock
    +close()
  }
  class FolderWorkspaceHandle
  class ArchiveWorkspaceHandle
  class StorageAdapter {
    <<interface>>
    +listDir() +stat() +readBytes() +readText()
    +writeAtomic() +writeExclusive() +mkdir() +rename()
    +remove() +removeTree() +copyFile() +hash() +baseline()
  }
  class ZipStorageAdapter
  class ZipCodec
  class NodeStorageAdapter
  class NotebookService
  class JobCore
  class AssetProtocol
  class Opener

  WorkspaceStorageFactory --> FolderWorkspaceHandle
  WorkspaceStorageFactory --> ArchiveWorkspaceHandle
  FolderWorkspaceHandle --> NodeStorageAdapter
  ArchiveWorkspaceHandle --> ZipStorageAdapter
  ArchiveWorkspaceHandle --> ZipCodec
  FolderWorkspaceHandle ..|> WorkspaceHandle
  ArchiveWorkspaceHandle ..|> WorkspaceHandle
  ZipStorageAdapter ..|> StorageAdapter
  NodeStorageAdapter ..|> StorageAdapter
  NotebookService --> WorkspaceStorageFactory
  JobCore --> WorkspaceStorageFactory
  AssetProtocol --> NotebookService
  Opener --> NotebookService
  Opener --> WorkspaceStorageFactory
```

- `NotebookService` and `job-core` stop constructing `NodeStorageAdapter(root)` directly; they accept a workspace descriptor `{ kind: 'folder' | 'archive', path }` (or the equivalent `workspaceKind` job field) and open through the factory functions returning an `OpenedWorkspace` handle.
- The core continues to see only `StorageAdapter` with `RelPath`; folder behavior and cache keys remain unchanged.
- Archive identity is the canonical archive file path, used by recents, last page, index cache, recovery, and Trash. `rootName` derives from the archive filename without `.zip` for namesake/initial-page resolution.
- Folder handles keep the existing direct filesystem semantics and direct OS-handler opening; archive handles provide adapter-backed assets, temporary extraction for OS opening, and archive file watching.

Alternative considered: extract archives into an app cache directory and sync back. Rejected because it creates a second source of truth, plaintext/stale-cache windows, and crash/conflict ambiguity.

### 3. ZIP storage adapter with semantic operations and grouped commits

`ZipStorageAdapter` holds an in-memory central-directory index and a staged-change overlay. Reads decompress only requested entries with declared-size/limit checks. Directory operations are logical over entry paths (`mkdir` records/synthesizes directories, `removeTree` filters prefixes, `rename` remaps prefix entries, `copyFile` copies an entry). `hash`/`baseline` use SHA-256 plus entry size/mtime, preserving conflict detection. Capabilities declare no symlink support, exclusive create, logical directory moves, content hashing, and atomic archive replacement rather than a real directory tree.

A `withStorageTransaction` helper delegates to `ZipStorageAdapter.runTransaction()` around each multi-write service mutation (save, rename/move, link rewrite, resource mutation, config edit, delete/restore/empty Trash, retention batch) so all adapter writes in that logical operation stage in the overlay and commit once. Reads during the operation observe staged state; an error discards the overlay. Single writes outside a mutation auto-wrap their own commit.

Commit algorithm:

1. Validate the archive fingerprint against the one recorded at open/last commit and confirm the writer lock is still owned.
2. Build the replacement archive from the staged overlay while copying unchanged entries' compressed payloads raw; compress changed entries; write local headers/data/central directory/EOCD (or Zip64 records).
3. Create a sibling temporary file in the archive directory with the original archive's file mode where supported, write the archive, and `fsync` the file.
4. Repeat the writer-lock and archive fingerprint checks, atomically rename over the archive, and `fsync` the parent directory where the platform supports it.
5. Swap the in-memory index to the new central directory, record the new fingerprint/timestamp for watcher suppression, and remove temporary files on every failure path.

Unchanged entries are copied as raw compressed bytes with their original compression method and metadata, so saving a page does not recompress images. Size and ratio guards bound parsing and extraction, though each commit still rewrites the full archive; tests cover large-asset notebooks.

### 4. Writer locking, strict external conflicts, and archive watcher

A hidden exclusive writer-lock sidecar next to the open archive contains a random token, PID, start time, and lease/heartbeat. It is cooperative between Cartapacio processes (including future MCP archive support) and is recovered when stale from dead processes or expired leases; close, quit, and failed open paths release it safely. The sidecar is excluded from notebook scanning/watching. External tools such as `7z`/`unzip` do not honor the lock, so the archive fingerprint check remains the backstop; a residual race between fingerprint verification and rename is accepted.

Read-only job handles do not take the writer lock; they open the archive snapshot for scan/search/tasks, relying on atomic rename to observe old or new complete files. Every commit verifies the archive fingerprint before replacing it. If the archive changed externally, the commit fails with a strict conflict/reload error and leaves both the external file and pending local edits recoverable; no optimistic rebase is attempted in v1. The watcher watches the archive file or its parent directory, debounces/coalesces events, ignores own commit fingerprints, reloads the central directory and reconciles silently when there are no local dirty edits, and preserves dirty editor content for explicit conflict on save. A corrupt external archive shows a non-fatal toast and preserves the previous usable snapshot.

### 5. Paths, limits, and plugin-gated reserved Trash entries

Archive entry names are validated and decoded as UTF-8; absolute paths, traversal, backslashes, NULs, duplicates, case-insensitive collisions, symlink/special entries, and invalid UTF-8 are rejected. Hidden entries are preserved and ignored by the notebook scanner; `.cartapacio/trash/` is owned by the archive Trash backend and excluded from all user-addressable paths and asset requests. Decompression verifies CRC and declared sizes and enforces per-read `maxBytes`, safe total/per-entry limits, and compression-ratio guards while allowing valid Zip64 archives above 4 GiB.

`ArchiveReservedTrashArea` maps the hidden Trash contract to `.cartapacio/trash/entries/<id>/` entries. When the active notebook's `trash` plugin is active, page/resource deletion, restore, permanent deletion, emptying, and retention batches run inside the mutation coordinator so snapshot writes and removals commit atomically with the rest of the operation. When the plugin is inactive, no `.cartapacio/trash/` entries are written; deletion still removes files in one atomic archive commit and Undo restores from the renderer's in-memory toast snapshot with another atomic commit, discarded when the toast closes. Existing hidden Trash entries remain in the archive and reappear if the plugin is re-enabled.

### 6. Archive assets, opener, and HIG dialog flow

The asset protocol resolves the authorized workspace handle and reads validated bytes through workspace storage instead of `realpath`/`readFileSync`, keeping traversal checks, image-only MIME allowlist, safe headers, and size limits. Archive resource opening validates path and blocked extension/mode, writes bytes into a random `0700` directory under app cache/temp with `0600` file mode, launches the OS handler, and cleans up on workspace close/quit plus a 24-hour TTL sweep for crash leftovers; folder resources keep direct validated opening.

The HIG dialog flow keeps a single `Open Notebook…` / `New Notebook…` action (and `Ctrl+O`) that opens a small parented modal action-picker dialog built as a boxed list with localized `Folder…` and `ZIP Notebook…` rows (and equivalent new-folder/new-ZIP choices), initial focus on the first row, `Esc`/Cancel dismissal, and imperative header-capitalized labels; the corresponding native picker opens after choosing a row. New archive creation uses the save-file picker, writes a new ZIP containing default `cartapacio.toml` and then runs the normal initial-page behavior, and rejects an existing target path with a concise error rather than overwriting. No OS MIME/default-handler registration is added.

```mermaid
sequenceDiagram
  participant UI as Renderer
  participant Svc as NotebookService
  participant WS as ArchiveWorkspaceHandle
  participant Tx as Storage Transaction
  participant Zip as ZipStorageAdapter
  participant Disk as Archive file

  UI->>Svc: openNotebook(zipPath)
  Svc->>WS: factory.open(path, 'open')
  WS->>Disk: acquire writer lock + read central directory
  Svc->>Svc: migrate legacy Trash + scan via job descriptor
  Svc-->>UI: snapshot (rootName = zip stem)

  UI->>Svc: savePage(workspaceId, page)
  Svc->>Tx: withStorageTransaction()
  Tx->>Zip: writeAtomic(page)
  Zip->>Zip: stage in overlay
  Tx->>Zip: commit()
  Zip->>Disk: verify fingerprint -> temp -> fsync -> rename
  Zip-->>WS: new fingerprint (suppress own watcher echo)
  Svc-->>UI: saved baseline

  Disk-->>WS: external file change event
  WS->>Svc: reload central directory + reconcile
```

### 7. Jobs and MCP boundary

`job-core.ts` accepts a serializable workspace descriptor and opens a read-only handle through the same factory, so scan/search/tasks use the same adapter and cancellation checks. MCP root validation remains folder-only in this change; folder MCP behavior and Trash migrations continue to work through the shared service. The follow-up MCP archive change can widen root validation without reworking storage internals.

## Risks / Trade-offs

- [Custom ZIP codec defects or interoperability gaps] → Cross-check fixtures with standard tools during development/CI, cover data descriptors, Zip64, UTF-8, raw-copy, malformed archives, and CRC/size mismatches; document supported methods.
- [Saving rewrites the entire archive and large notebooks can feel slow] → Group writes per operation, raw-copy unchanged entries, enforce bounded parse/extraction limits, run commits asynchronously, keep edits non-blocking where possible, and test large-asset fixtures; incremental updates, streaming writes, and extra progress UI are deferred by decision.
- [Crash or external tool race corrupts/loses data] → Sibling temp + fsync + atomic rename, sidecar writer lock with stale recovery, pre-commit fingerprint check, strict conflict errors leaving local edits recoverable, no partial in-place writes; external tools ignoring the cooperative lock are caught by the fingerprint except for the narrow verify-to-rename race.
- [ZIPs made by OS “Compress” wrap content in a folder] → Enforce and document strict root layout; wrapper folders remain ordinary notebook folders rather than being auto-unwrapped.
- [Zip64 edge-case bugs for >4 GiB or >65,535 entries] → Synthetic Zip64 header/offset fixtures and boundary tests plus independent tool validation where available.
- [Temp extraction of archive assets leaks files or executes content] → Random private temp directories, restricted permissions, blocked extensions/modes, cleanup on workspace close/quit and a 24-hour stale TTL sweep; never expose generic `file://` archive paths.
- [Unexpected `.zip` double-click opens an archive manager] → Do not hijack system `.zip` associations; document that archives open from Cartapacio's dialog, CLI, and explicit path flows.
- [Watcher sees own commits or half-written archives] → Atomic rename ensures readers see complete files; suppress own commit fingerprints; debounce external reloads and preserve previous snapshots on reload failure.
- [Folder behavior regressions during host generalization] → Keep folder adapter behavior and cache keys stable; run existing folder test suites/E2E alongside archive tests.

## Migration Plan

1. Implement and fixture-test the ZIP codec and `ZipStorageAdapter` (Zip64, grouped atomic commits, raw compressed-payload copy, safety checks).
2. Introduce workspace descriptors/factory and refactor service, jobs, watcher, asset protocol/opener, state/recents, and Trash integration; verify folder regressions stay green.
3. Add archive watcher, cooperative sidecar writer lock, strict external-change conflict flow, temporary extraction cleanup with 24-hour TTL, and HIG archive chooser/creation/open dialog flows with CLI/second-instance support.
4. Add E2E and stress coverage, update documentation notebook and specs, run `scripts/verify.sh` and strict OpenSpec validation, then archive the change. Folder notebooks require no data migration; new `.zip` files are standard archives and can be copied or extracted externally.
