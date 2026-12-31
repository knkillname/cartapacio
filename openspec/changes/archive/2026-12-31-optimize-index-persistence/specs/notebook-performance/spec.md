# Spec Delta

## ADDED Requirements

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
