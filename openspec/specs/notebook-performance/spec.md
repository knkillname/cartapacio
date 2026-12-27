# notebook-performance Specification

## Purpose
Keeps notebook opening, refresh, task collection, and search responsive on large notebooks through cancellable background work and process-local metadata reuse.

## Requirements

### Requirement: Off-main-loop cancellable notebook refresh
Opening or refreshing a notebook, collecting tasks, and running search scans MUST execute off the GTK main loop with a cancellable job so the window remains interactive, superseded jobs stop scanning and cannot update UI state, and only the latest completed refresh is applied.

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
Repeated scans MUST reuse bounded in-memory page header and display-title inspection for files whose path, size, and modification time are unchanged, MUST invalidate entries when a file changes, is renamed, or is deleted, and MUST NOT store cache or index files inside notebooks.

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
