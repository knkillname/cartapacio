# Spec Delta

## ADDED Requirements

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
