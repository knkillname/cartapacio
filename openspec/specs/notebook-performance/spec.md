# notebook-performance Specification

## Purpose
Keeps notebook opening, refresh, task collection, and search responsive on large notebooks through cancellable background work and process-local metadata reuse.

## Requirements

### Requirement: Off-main-loop cancellable notebook refresh
Opening or refreshing a notebook, collecting tasks, and running search scans MUST execute in an asynchronous job runner (Electron utilityProcess or worker_threads; Web Worker in future adapters) with requestId correlation and cancellation so the Electron main process and renderer remain interactive, superseded jobs stop scanning and cannot update UI state, and only the latest completed refresh is applied.

#### Scenario: Large notebook refresh keeps the window responsive
- **WHEN** the user opens or refreshes a notebook whose scan takes noticeable time
- **THEN** the window continues to process input and redraw while the scan runs, the previous snapshot or placeholder remains visible, and a single accessible loading spinner appears only after a short HIG-aligned delay so short scans do not flash a spinner

#### Scenario: Superseded refresh is discarded
- **WHEN** a second refresh is requested before the first scan completes
- **THEN** the first scan is cancelled at the next safe check, its completion is ignored if it still arrives later, and only the second snapshot is applied

#### Scenario: Refresh failure preserves the previous notebook
- **WHEN** a background refresh fails because the notebook root or a directory becomes unreadable
- **THEN** the application reports a concise toast error and keeps the previous usable notebook snapshot and open page intact

#### Scenario: Mutations apply their own follow-up scan
- **WHEN** a page creation, rename, move, delete, resource mutation, or settings change triggers a refresh
- **THEN** pending edits are flushed before the mutation, the latest scan result is applied, and the open page or placeholder state stays consistent with disk

### Requirement: Process-local page metadata reuse
Repeated scans MUST reuse bounded page metadata cached in memory and in the disposable persistent index for files whose path, size, and modification time are unchanged, MUST invalidate entries when a file changes, is renamed, or is deleted, and MUST NOT store cache or index files inside notebooks.

#### Scenario: Unchanged headers are reused
- **WHEN** a notebook is rescanned without changes to a page file's path, size, or modification time
- **THEN** the scanner reuses the cached page metadata and does not reload the full body to display the page title

#### Scenario: External file changes invalidate cached metadata
- **WHEN** a note is edited, touched, replaced, or deleted externally before the next refresh
- **THEN** the next scan reflects the new content, title, or absence without using stale cached metadata

#### Scenario: Cache never writes into notebooks
- **WHEN** scanning, refreshing, or caching page metadata runs
- **THEN** no cache, index, or manifest file is created or modified inside any notebook folder

### Requirement: Refresh cancellation and stale-generation safety
The refresh coordinator MUST associate each request with a monotonically increasing generation token, MUST reject applying a snapshot or error from an older generation, and MUST make cancellation observable to scans between filesystem entries.

#### Scenario: Older generation cannot overwrite newer state
- **WHEN** a completion callback for generation N runs after generation N+1 has been requested or applied
- **THEN** the generation N callback does not change the notebook snapshot, sidebar, task list, or open page

#### Scenario: Cancellation stops directory traversal early
- **WHEN** a scan is cancelled while traversing a large directory tree
- **THEN** it checks the cancellation signal between entries and returns without completing a full traversal

### Requirement: Large notebook stress verification
The test suite MUST include a deterministic large-notebook fixture with at least 1,000 marker-valid pages, nested bundles, assets, multiple ignored folders, and tasks, and MUST verify scan, sidebar flattening, task collection, ignored-folder filtering, cancellation, and stale-result rejection while reporting timing measurements.

#### Scenario: Stress fixture produces complete correct results
- **WHEN** the large-notebook stress test generates the fixture and runs scan, task collection, and sidebar flattening
- **THEN** the expected page count, ordering, pending tasks, ignored exclusions, and titles are correct

#### Scenario: Cancellation and stale-result checks are covered
- **WHEN** the stress test requests a second generation during a slow or instrumented scan
- **THEN** the first scan stops early and its stale result is never applied

#### Scenario: Timing baseline is recorded
- **WHEN** the stress test or benchmark runs
- **THEN** it reports scan, task collection, and sidebar timing measurements in its output so regressions can be compared before release

### Requirement: Persistent disposable incremental index
The application MUST maintain a versioned, disposable incremental index snapshot under the platform app cache directory outside notebooks, keyed by workspace identity, storing compact page metadata and normalized search text with stat/content-hash invalidation. The index MUST never be the source of truth, MUST be rebuilt when missing, corrupted, or schema-mismatched, and clearing it MUST only cause recomputation.

#### Scenario: Warm start uses cached metadata
- **WHEN** the application opens an unchanged notebook with a valid index snapshot
- **THEN** it presents the notebook snapshot without rereading unchanged note bodies and reconciles changed entries in the background job runner

#### Scenario: Corrupt or stale index rebuilds safely
- **WHEN** the index snapshot is malformed, has an unknown version, or belongs to another workspace
- **THEN** the application ignores or deletes only that cache snapshot and rebuilds it from the notebook without touching notebook files

#### Scenario: External edit invalidates indexed entry
- **WHEN** a page changes on disk outside the app so its size, mtime, or content hash differs
- **THEN** reconcile updates the index entry, page tree/search results, and any clean open page, while preserving dirty editor content

### Requirement: Debounced external file watching and reconcile
The desktop host MUST provide a debounced recursive file watcher port that batches external filesystem changes, suppresses echoes from the application's own atomic writes, and coalesces a full reconcile scan when events overflow, watcher errors occur, or events are unavailable. Watcher notifications MUST NOT open unsolicited dialogs or overwrite dirty editor content; conflict resolution remains tied to explicit save.

#### Scenario: External edit refreshes notebook state
- **WHEN** Git, Syncthing, or another editor creates, changes, renames, or deletes files in the open notebook
- **THEN** the watcher triggers a debounced reconcile that updates the page tree, search/tasks index, and clean open page without stealing focus

#### Scenario: Dirty editor is preserved on external change
- **WHEN** an externally edited open page has unsaved local changes
- **THEN** local editor content remains intact without a popup, and an explicit save later presents the conflict choices

#### Scenario: Watcher overflow recovers
- **WHEN** the watcher reports an overflow or error or cannot deliver reliable events
- **THEN** the host schedules a coalesced full reconcile scan and applies the latest generation only

### Requirement: Responsive page mutation link rewrites
Page and resource rename/move mutations MUST avoid full Markdown parsing for unrelated notes and MUST reuse stat-keyed metadata caches so link rewrites and follow-up reconcile stay responsive on large notebooks without changing link rewrite or ignore semantics.

#### Scenario: Unrelated large notes are skipped during link rewrites
- **WHEN** a page or resource is renamed or moved and the notebook contains large notes with no inline link/image syntax or no reference to the old filename stem
- **THEN** those notes are not parsed as Markdown during link rewriting, while every note whose destinations reference the moved path is still rewritten byte-preservingly

#### Scenario: Mutation follow-up reconcile reuses unchanged entries
- **WHEN** a rename/move mutation triggers reconcile and unchanged note files retain the same path, size, and modification time in the previous disposable index
- **THEN** reconcile reuses their indexed metadata and normalized text without rereading their bodies, while renamed, changed, or new files are read and reindexed

#### Scenario: Scan metadata cache stays in memory and invalidates on change
- **WHEN** repeated scans or mutation refreshes run on the same open workspace
- **THEN** marker-validity metadata is reused only while path, size, and modification time match, and no cache file is created or modified inside the notebook

#### Scenario: Large-notebook rename remains interactive
- **WHEN** a user renames a page in a notebook with thousands of files and multi-megabyte unrelated notes
- **THEN** the mutation completes without full-body Markdown parsing of unrelated notes and keeps the Electron main process responsive enough to avoid a desktop "not responding" state

### Requirement: Reproducible large-notebook performance benchmarks
The repository MUST provide a deterministic generator and benchmark harness for a Don Quijote–themed multi-megabyte notebook containing linked pages, tasks, tables, formulas, Mermaid diagrams, SVG resources, journal entries, an ignored folder, and large manuscript notes. Generated corpus and results MUST stay local/ignored, MUST NOT require network access or personal notebook data, and performance changes MUST report before/after timings from this harness.

#### Scenario: Deterministic Don Quijote corpus generation
- **WHEN** the benchmark generator runs with a target directory
- **THEN** it deterministically creates the documented page/resource/config corpus with expected counts and rich link/task/math/table/diagram content without reading personal notebooks

#### Scenario: Harness measures optimization scenarios
- **WHEN** the benchmark runner executes against a clean baseline and a candidate implementation
- **THEN** it records comparable timings for scan, reconcile, link rewrite/service rename, search, task collection, page information, productivity, storage, recovery, and archive operations with stable result counts

#### Scenario: Generated data stays out of repository history
- **WHEN** the generator or runner executes in the repository
- **THEN** output folders/files remain in ignored temporary locations, require no network, and do not modify product notebooks or app state

### Requirement: Efficient index reconciliation and persistence
Disposable index reconciliation MUST compare entries without serializing full normalized bodies, MUST reuse unchanged entry references, and MUST avoid rewriting the full cache snapshot when no index entry or schema changed. Cache serialization and fsync MUST not block the Electron main process or notebook mutation/refresh responses.

#### Scenario: Unchanged entries are compared without body serialization
- **WHEN** reconcile evaluates a stat-identical page against the previous index
- **THEN** equality uses identity/scalar fields and reuses the previous entry without JSON-serializing normalized text

#### Scenario: No-op refresh skips cache rewrite
- **WHEN** reconcile finishes with the same index entries and workspace identity as the prior snapshot
- **THEN** the cache file is not rewritten and no unnecessary fsync occurs

#### Scenario: Cache persistence stays off the interaction path
- **WHEN** an index snapshot must be saved after a change
- **THEN** serialization/fsync is scheduled off the main interaction path or debounced with atomic replacement, and a failure does not corrupt the previous valid cache

#### Scenario: Normalization output remains exact and faster
- **WHEN** `normalizeText` processes accented, uppercase, and mixed text before/after optimization
- **THEN** outputs and search/location matching remain byte-for-byte identical while large-body processing is faster

### Requirement: Indexed link rewrite candidates
Page and asset link rewrites MUST use maintained link adjacency to select candidate referencing notes when a current workspace index is available, while preserving byte-preserving rewrite semantics and skipping unrelated large notes.

#### Scenario: Graph selects referencing notes
- **WHEN** a page or asset is renamed or moved in an open workspace with a link index
- **THEN** only notes whose indexed destinations reference the old path are parsed and rewritten, yielding the same results as a full scan

#### Scenario: Unrelated notes are not read for candidate selection
- **WHEN** note adjacency shows no reference to the old path
- **THEN** rewrite candidate discovery does not scan or read unrelated notes

### Requirement: Cached hashing and non-blocking file I/O
Storage adapters MUST cache content hashes keyed by path and stat identity for reuse in baseline and expected-conflict checks, update entries after successful writes, and invalidate them when stat identity changes. Heavy hashing and durable write/fsync work for large files MUST run without blocking the main interaction thread while preserving atomic replacement, conflict detection, and permission bits.

#### Scenario: Unchanged file avoids duplicate hashing
- **WHEN** a save starts from a baseline for an unchanged file and no external modification occurred
- **THEN** expected-conflict validation reuses the stat-keyed content hash instead of rereading and hashing the full file again

#### Scenario: External change invalidates cached hash
- **WHEN** size, mtime, inode, watcher event, or content probe indicates an external modification
- **THEN** the cached hash is ignored/recomputed and stale content is rejected by existing conflict rules

#### Scenario: Own save updates cache atomically
- **WHEN** an atomic write succeeds
- **THEN** the cache records the new stat/hash for the written path and subsequent reads/saves remain consistent with the new baseline

#### Scenario: Large-note save stays responsive
- **WHEN** the user saves a multi-megabyte note
- **THEN** hashing/serialization/fsync work does not block the main process long enough to freeze interaction, and failure leaves the original file and temporary artifacts safe
