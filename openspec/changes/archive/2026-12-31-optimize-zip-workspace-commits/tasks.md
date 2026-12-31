# Tasks

- [x] 1.1 Preserve raw compressed entry data/metadata for unchanged archive records and update `zip-codec`/adapter serialization to copy unchanged entries without recompression while preserving Zip64/UTF-8/unknown entries/comments.
- [x] 1.2 Remove duplicate full-archive validation reads without weakening lock/fingerprint conflict detection, and add worker/async archive rebuild+fsync with rollback and transaction semantics.
- [x] 1.3 Add archive compatibility/lock/conflict/rollback/benchmark tests including large ZIP rename/resource mutation timings on Don Quijote.
- [x] 2.1 Update relevant development documentation with archive commit design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor raw-record/worker transaction helpers for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
