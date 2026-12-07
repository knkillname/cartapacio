# Tasks

## 1. Vault tree and ordering

- [x] 1.1 Add `src/cartapacio/domain/vault_tree.py` with `VaultTree`, `VaultSection`, `VaultPageEntry`, `VaultAsset`, `IgnoredFile`, `PageCollision`, and `ScanProblem`; verify `tests/domain/test_vault_tree.py` covers sorted, unique children and required report fields.
- [x] 1.2 Add a `VaultOrdering` class using locale-aware case-insensitive collation and a deterministic tie-break; verify `tests/domain/test_vault_order.py` covers section-before-page grouping, case variants, and asset ordering.

## 2. Repository port and vault scan

- [x] 2.1 Add `src/cartapacio/domain/page_repository.py` with the `PageRepository` protocol and repository error type for scan, read, write, move, and delete; verify the GTK-free import test and `hatch check` accept it.
- [x] 2.2 Implement `FileSystemPageRepository.scan()` in `src/cartapacio/infrastructure/filesystem_page_repository.py`; verify `tests/integration/test_vault_scan.py` shows the basic fixture tree with `Projects` and `Projects/Design` as sections and `w` as a page namespace.
- [x] 2.3 Add hidden-entry and symbolic-link skipping to the walk; verify a temporary vault with `.git/`, `.draft.md`, and a link keeps all three out of the tree and the ignored report.
- [x] 2.4 Add asset collection and unsupported-page retention; verify `w/diagram.png` is an asset of `w` and `newer.md` appears as an unsupported page.
- [x] 2.5 Add ignored-file reporting for invalid slug, missing header, malformed header, and non-UTF-8 bytes; verify every basic-fixture invalid file appears with its typed reason and the rest of the scan still completes.
- [x] 2.6 Add namespace pairing and empty-section handling; verify `broken.md` with a missing header plus `broken/` yields a section, and an empty directory yields an empty section.
- [x] 2.7 Add case-insensitive collision reporting and ordering to the scan result; verify `Projects/Roadmap` and `Projects/roadmap` are both kept and reported as a collision, while `w` and `w/` are not.
- [x] 2.8 Add vault validation and repository errors; verify scanning a missing path or a regular file fails with the documented repository error.

## 3. Page CRUD primitives

- [x] 3.1 Implement `read_page`; verify supported, unsupported, missing, and unclassifiable cases, including a CRLF page whose header and body keep their line endings.
- [x] 3.2 Implement `write_page` through `AtomicWriter`; verify a CRLF page with comments and unknown keys round-trips, a new page is created in an existing section, a missing parent fails without creating a file, and a failed replacement keeps the old file.
- [x] 3.3 Implement `move_page` as a file-only rename; verify the file moves, the namespace and assets stay behind, an existing destination is refused, and a missing source fails.
- [x] 3.4 Implement `delete_page` as a file-only unlink; verify the file is removed, the namespace and child pages remain, and a missing page fails.

## 4. Debug command and documentation

- [x] 4.1 Add `src/cartapacio/debug.py` with `scan --vault PATH`; verify `hatch run python -m cartapacio.debug scan --vault tests/fixtures/vaults/basic` prints the tree, unsupported marker, ignored report, and collision report.
- [x] 4.2 Add CLI tests for deterministic output and failure behavior; verify the fixture output is stable and a missing or non-directory vault exits non-zero.
- [x] 4.3 Document the debug scan command in `README.md`; verify the documented command runs exactly as written.

## 5. Integration verification

- [x] 5.1 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 5.2 Run `hatch test --cover` and verify the suite passes with full coverage of the new modules.
- [x] 5.3 Run the documented debug scan against both `basic` and `links` fixtures and confirm sections, pages, assets, ignored files, and collisions match the specs.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
