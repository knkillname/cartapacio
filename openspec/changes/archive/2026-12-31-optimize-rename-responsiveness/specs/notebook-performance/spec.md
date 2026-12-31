# Spec Delta

## ADDED Requirements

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
