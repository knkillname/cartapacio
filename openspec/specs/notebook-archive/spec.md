# notebook-archive Specification

## Purpose
Defines single-file ZIP notebook containers and live-editing behavior so a notebook can be opened, edited, and saved atomically while remaining a standard ZIP archive.

## Requirements

### Requirement: ZIP notebook container format
A `.zip` notebook MUST be a standard ZIP archive with notebook content at the archive root, using the same relative pages, resources, and root configuration as a folder notebook, MUST support Zip64 read/write, UTF-8 names, and store or deflate entries, and MUST reject encrypted or unsupported entries without modifying the file.

#### Scenario: Standard ZIP extracts as a notebook
- **WHEN** a user creates or edits a `.zip` notebook and inspects it with a standard archive tool
- **THEN** the archive extracts into the same relative page, resource, and `cartapacio.toml` paths used by folder notebooks, and the extracted folder opens as an equivalent notebook

#### Scenario: Wrapper directory is not auto-unwrapped
- **WHEN** a ZIP created by an external compressor contains all pages and `cartapacio.toml` inside a single top-level folder
- **THEN** Cartapacio treats that folder as an ordinary notebook folder entry rather than silently rebasing the notebook root, and root-level `cartapacio.toml` is not read from inside it

#### Scenario: Zip64 limits are supported
- **WHEN** a notebook contains an entry or archive offset beyond the classic 4 GiB limit, or more than 65,535 entries
- **THEN** opening, reading, editing, and saving succeed using Zip64 fields without rejecting the archive

#### Scenario: Unknown entries are preserved
- **WHEN** a `.zip` notebook contains unmanaged files, ignored-folder content, hidden non-reserved entries, or extra metadata not used by Cartapacio
- **THEN** saving the notebook preserves those entries without deleting or rewriting them as pages

#### Scenario: Encrypted or unsupported archives are rejected
- **WHEN** the user selects a ZIP with encrypted entries or an unsupported compression method
- **THEN** opening fails with a concise error, the archive remains unchanged, and the previous notebook or placeholder stays usable

### Requirement: Archive path safety and bounded extraction
The archive layer MUST reject entry names that are absolute, contain traversal, backslash, NUL, duplicate or case-colliding names, symlink entries, or sizes that exceed declared safe limits, while keeping internal reserved `.cartapacio/` entries inaccessible to user-addressable paths.

#### Scenario: Traversal or absolute entry is rejected
- **WHEN** a ZIP contains an entry whose name is absolute, contains `..`, a backslash, or a NUL byte
- **THEN** opening fails safely without extracting or writing any file outside the archive workspace

#### Scenario: Duplicate or case-colliding entries are rejected
- **WHEN** a ZIP contains two entries with the same name or names that differ only by letter case
- **THEN** opening fails with a clear path-collision diagnostic and leaves the archive untouched

#### Scenario: Symlink or special entry is rejected
- **WHEN** a ZIP contains a symlink or non-regular-file entry
- **THEN** opening fails with a concise unsupported-entry error without creating a symlink or reading outside the archive

#### Scenario: Oversized or bomb-like entry is rejected
- **WHEN** a ZIP declares or produces decompressed data beyond per-entry, total-workspace, or ratio safety limits, or mismatches declared sizes or checksums
- **THEN** opening fails without exhausting memory or modifying the archive, and the previous notebook state remains usable

#### Scenario: Reserved entries stay hidden from notebook paths
- **WHEN** a notebook page, resource, configuration, or link operation names a path under `.cartapacio/`
- **THEN** the operation rejects it as hidden without reading or modifying reserved archive entries

### Requirement: Live-editing ZIP storage adapter
An open archive workspace MUST implement the storage port over ZIP entries, decompress only requested entries, group mutations per logical operation, commit by writing a sibling temporary file, fsyncing it, and atomically renaming it over the archive, and copy unchanged entries as raw compressed records.

#### Scenario: Saving a page updates the archive atomically
- **WHEN** the user saves an edited page in a `.zip` notebook
- **THEN** the updated archive replaces the original atomically while all other entries remain present and readable, and no temporary file remains

#### Scenario: Unchanged entries are not recompressed
- **WHEN** a save changes one page while images and other pages are unchanged
- **THEN** unchanged entries retain their original compression method and compressed bytes while only changed entries are recompressed

#### Scenario: Multi-write operation makes one archive commit
- **WHEN** a rename, move, link rewrite, or resource mutation rewrites several pages or entries in one logical operation
- **THEN** the operation performs one grouped archive replacement rather than one full archive rewrite per changed file

#### Scenario: Failed commit preserves the previous archive
- **WHEN** writing the temporary archive, fsyncing, or renaming over the original fails
- **THEN** the original archive remains readable with its previous contents, pending mutations are not reported as saved, and temporary artifacts are cleaned up

#### Scenario: Folder-only capabilities are declared truthfully
- **WHEN** the archive adapter reports its storage capabilities
- **THEN** it declares no symlink support, preserves content-hash and exclusive-create behavior, and reports atomic replacement semantics instead of pretending to support a real directory tree

### Requirement: Archive writer locking and external-change detection
Archive workspace commits MUST be serialized by an exclusive writer lock with stale-lock recovery, MUST detect external archive changes before replacing the file, and MUST surface a conflict instead of overwriting when the archive changed since open or another writer holds it.

#### Scenario: External repack is detected before overwrite
- **WHEN** the archive file is replaced or modified externally after it was opened and the user tries to save
- **THEN** the save is rejected with a conflict/reload error, the external archive remains intact, and pending local edits stay recoverable

#### Scenario: Concurrent writers cannot silently clobber
- **WHEN** two processes or an external tool attempt to write the same open archive concurrently
- **THEN** the lock or pre-commit archive check rejects the stale writer without overwriting the newer contents

#### Scenario: Stale lock is recovered
- **WHEN** a previous writer crashed and left a lock belonging to a dead process or expired lease
- **THEN** the next open or commit recovers safely, reports no false permanent lock failure, and leaves the archive usable

#### Scenario: Lock release follows workspace lifecycle
- **WHEN** the workspace closes, the application quits, or the archive open fails after locking
- **THEN** the archive lock is released or left recoverable without blocking later opens

### Requirement: Archive external watcher and reconcile
The host MUST watch the open archive file and debounce or coalesce external changes into a reconcile scan, suppress echoes of its own commits, preserve dirty editor content on external changes, and show a non-fatal error preserving the previous snapshot when reload fails.

#### Scenario: External archive edit refreshes notebook state
- **WHEN** another tool replaces the open `.zip` with an archive containing a new page or changed resource
- **THEN** a debounced reconcile updates the page tree, search/tasks index, and clean open page without stealing focus

#### Scenario: Own commit does not reload the notebook
- **WHEN** Cartapacio saves the archive itself
- **THEN** watcher echo is suppressed so the notebook does not reload, clear state, or emit duplicate change notices

#### Scenario: Dirty editor is preserved on external archive change
- **WHEN** the open archive changes externally while the editor has unsaved local changes
- **THEN** local editor content remains intact without a popup and a later explicit save reports a strict archive conflict without overwriting or rebasing onto the external archive

#### Scenario: Corrupt external archive is non-fatal
- **WHEN** the archive becomes unreadable or invalid externally while open
- **THEN** a concise error toast is shown and the previous usable snapshot and open page remain intact until the user retries or opens another notebook

### Requirement: Archive-backed resources and temporary extraction
Archive resources MUST be listed and mutated through workspace storage, images served by the hardened asset protocol using adapter containment and MIME/header rules, and system-handler opening MUST extract validated bytes to a private managed temporary file with blocked-extension checks and cleanup.

#### Scenario: Archive image renders through the asset protocol
- **WHEN** a page in a `.zip` notebook references a supported image entry inside the archive
- **THEN** Read view loads it through the hardened asset protocol with the image MIME type and safe headers, without exposing a generic archive path or network fetch

#### Scenario: Unsafe archive asset requests are rejected
- **WHEN** a renderer requests a hidden, traversal, non-image, or missing entry through the asset protocol
- **THEN** the handler returns a safe error without returning notebook or reserved Trash bytes

#### Scenario: Archive resource opens with the system handler
- **WHEN** the user activates a permitted resource from an archive workspace
- **THEN** validated bytes are written with restricted permissions to a private managed temporary file, the operating system default handler opens that file, and the temporary file is removed on workspace close or application quit or by a 24-hour stale TTL sweep after a crash

#### Scenario: Blocked executable resource is not extracted
- **WHEN** an archive resource has a blocked launcher/executable extension or executable mode
- **THEN** opening is rejected with a concise error and no temporary executable file is written

### Requirement: Archive internal Trash namespace
When the notebook's `trash` plugin is active, the reserved hidden `.cartapacio/trash/` tree MUST be stored inside the ZIP, with Trash snapshot and page or resource removal committed atomically; when inactive, no new persistent Trash entries are written and deletion uses memory-only Undo semantics.

#### Scenario: Active plugin delete commits Trash snapshot and removal atomically
- **WHEN** the `trash` plugin is active and the user deletes a page or resource from a `.zip` notebook
- **THEN** the archive commit stores the exact Trash snapshot under `.cartapacio/trash/entries/<id>/` and removes the original entries, and a failed commit leaves both the previous archive and original page intact

#### Scenario: Inactive plugin delete writes no archive Trash entry
- **WHEN** the `trash` plugin is inactive and the user deletes a page or resource from a `.zip` notebook
- **THEN** one atomic archive commit removes the files without creating `.cartapacio/trash/` entries, and Undo from the visible toast snapshot restores exact bytes in another atomic commit until the toast closes

#### Scenario: Restore from archive Trash is atomic
- **WHEN** the `trash` plugin is active and the user restores a free Trash entry in a `.zip` notebook
- **THEN** the original exact files are recreated in the archive and the Trash entry is removed in one commit, while collisions leave the archive and entry unchanged

#### Scenario: Emptying archive Trash preserves notebook content
- **WHEN** the `trash` plugin is active and the user confirms permanently deleting an entry or emptying Trash in an archive workspace
- **THEN** only matching `.cartapacio/trash/` entries are removed in the archive commit and all pages, resources, configuration, and unmanaged entries remain unchanged

#### Scenario: Disabled plugin preserves existing hidden archive Trash
- **WHEN** the `trash` plugin is inactive during archive saves
- **THEN** existing `.cartapacio/trash/` entries remain untouched and hidden in the archive and reappear in the Trash dialog if the plugin is re-enabled

#### Scenario: Archive Trash entries remain invisible
- **WHEN** an archive workspace with Trash entries is scanned, searched, or listed in resources
- **THEN** no `.cartapacio/trash/` content appears as a page, resource, task, link target, or search result

### Requirement: Archive workspace identity and background jobs
Archive workspaces MUST use a canonical file path identity for recents, last page, index cache, recovery, and Trash, and scan, search, and task collection MUST run through the background job runner using the archive storage descriptor without blocking the UI.

#### Scenario: Background jobs operate on archives
- **WHEN** the user searches or collects pending tasks in a `.zip` notebook
- **THEN** jobs open the archive workspace asynchronously and return the same results as the equivalent extracted folder, with cancellation and stale-generation handling preserved

#### Scenario: Archive identity persists across reopen
- **WHEN** the user opens a `.zip` notebook, selects a page, closes Cartapacio, and reopens the same archive
- **THEN** the recent picker includes the archive path, the last page is restored if valid, and folder notebooks with different paths are unaffected

#### Scenario: Invalid archive selection keeps current state
- **WHEN** the user chooses a missing, malformed, encrypted, or unsupported `.zip` file as a notebook
- **THEN** a brief toast error appears and the current notebook or placeholder remains usable without modifying the selected file

#### Scenario: Recovery and cache stay outside archives
- **WHEN** an archive workspace writes recovery snapshots or index cache entries
- **THEN** those files remain in app state/cache directories keyed by the archive identity, and no cache, index, or recovery file is added to the archive

### Requirement: Open archive dialog and creation flow
The application MUST keep a single `Open Notebook…` and `New Notebook…` action that opens a parented HIG modal picker with localized `Folder…` and `ZIP Notebook…` choices before the native picker, MUST create new `.zip` notebooks only at non-existing paths, and MUST NOT register OS-wide `.zip` associations.

#### Scenario: Open action uses HIG picker dialog
- **WHEN** the user activates `Open Notebook…` or `Ctrl+O`
- **THEN** a parented modal boxed-list picker appears with initial focus on the first row, localized `Folder…` and `ZIP Notebook…` actions, Cancel first in button order, and Esc dismissal, and choosing a row opens the corresponding native folder or file picker

#### Scenario: New action offers folder and ZIP choices
- **WHEN** the user activates `New Notebook…`
- **THEN** a matching parented HIG picker offers creating in an empty folder or choosing a new `.zip` path through the save-file picker, with Cancel/Esc and keyboard accessibility

#### Scenario: New ZIP notebook never overwrites an existing path
- **WHEN** the user chooses a new `.zip` path where a file or folder already exists
- **THEN** creation fails with a concise error and leaves the existing path completely unchanged

#### Scenario: New ZIP notebook is initialized
- **WHEN** the user chooses a free `.zip` path
- **THEN** a new valid ZIP notebook is created at that path with the default `cartapacio.toml` and initial-page behavior of a new folder notebook

#### Scenario: No system-wide ZIP association is registered
- **WHEN** Cartapacio is installed or runs
- **THEN** it does not claim the operating system default handler for all `.zip` files, and `.zip` notebooks open through Cartapacio's dialog, CLI, and explicit path flow only

### Requirement: Incremental raw-entry archive commits
ZIP workspace commits MUST preserve and reuse raw compressed bytes and metadata for unchanged entries instead of recompressing them, and MUST avoid duplicate full-archive reads when validating fingerprints. Archive rebuild, compression, and fsync for large mutations MUST be scheduled without blocking the main interaction thread while preserving atomic replacement, lock verification, external-change conflicts, Zip64/UTF-8, and unknown-entry preservation.

#### Scenario: Unchanged entries reuse raw bytes
- **WHEN** a page or resource mutation commits a ZIP archive with many unchanged entries
- **THEN** unchanged entries are copied from cached raw compressed data/metadata without recompression and the resulting archive extracts equivalently

#### Scenario: External change detection stays strict
- **WHEN** the archive changes externally before commit or the writer lock is lost
- **THEN** the commit fails with the existing conflict/lock error, leaves the previous archive usable, and does not apply stale staged changes

#### Scenario: Failed or partial commit rolls back cleanly
- **WHEN** temporary archive writing, fsync, rename, or worker execution fails
- **THEN** temporary files are removed, staged state is restored, and the original archive remains intact

#### Scenario: Large archive mutation stays responsive and atomic
- **WHEN** a large ZIP notebook undergoes a grouped rename/resource mutation
- **THEN** archive preparation/write/fsync runs off the main interaction path, the archive is replaced atomically, and the notebook remains responsive
