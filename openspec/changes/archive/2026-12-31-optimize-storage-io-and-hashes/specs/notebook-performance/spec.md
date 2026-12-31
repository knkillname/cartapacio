# Spec Delta

## ADDED Requirements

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
