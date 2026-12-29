# Tasks

## 1. Fix Windows fsync and tests

- [x] 1.1 Change temp-file fsync descriptors to `r+` in `ZipStorageAdapter` and `FolderTrashArea`; guard POSIX mode/symlink tests on Windows and use `basename()` for the MCP archive lock-path test helper.
- [x] 1.2 Add Windows static contract assertions and run focused archive/Trash/MCP/Windows workflow tests plus full `scripts/verify/verify.sh`.

## 2. Documentation and verification

- [x] 2.1 Record the fix under `CHANGELOG.md` Unreleased Fixed; confirm no documentation notebook page update is required because behavior matches existing archive/Trash contracts.
- [x] 2.2 Run final strict checks, resolve any verify-change finding, archive the change, commit/push, and monitor the next GitHub Actions run for Windows success.
