# Tasks

## 1. Archive-aware MCP root authorization

- [x] 1.1 Extend `AuthorizedRoot`/`AuthorizedRoots` to accept valid `.zip` notebook files alongside folders, validate archives strictly with the shared codec, derive archive stem names, and keep folder/symlink/hidden/traversal checks intact; verify root validation tests for folders, valid archives, malformed/encrypted/unsafe/hidden/symlinked archives, and duplicate roots.
- [x] 1.2 Make relative-path resolution archive-aware (syntactic archive-entry validation, folder realpath/symlink checks, nullable absolute path) and reject hidden/traversal/unreserved paths for both kinds; verify path safety tests.

## 2. Runtime integration, locking, and lifecycle

- [x] 2.1 Open archive roots through the shared workspace factory and `NotebookService`, avoid installing GUI watchers when `persistGuiState` is false, and make every MCP read/write/search/task/resource/config/Trash operation work on archives; verify MCP archive read-only integrity plus CRUD/Trash/config behavior.
- [x] 2.2 Handle archive writer lock coordination and cleanup: reject locked roots cleanly, roll back opened roots on failed startup, add `McpRuntime.close()` disposal, release locks on clean CLI EOF/signals, and recover stale locks; verify lock contention, shutdown release, and failed-startup cleanup tests.
- [x] 2.3 Enforce strict archive conflicts for MCP updates when an external tool replaces the archive after read, with original archive and external contents preserved; verify conflict tests.

## 3. Stdio integration and coverage

- [x] 3.1 Add stdio production-bundle coverage opening a `.zip` root over MCP, listing/reading a page, clean EOF shutdown, lock removal, and archive integrity; verify CLI/stdio tests and OpenMCP/catalog tests stay green.

## 4. Documentation and refactor

- [x] 4.1 Update affected documentation under `docs/` for MCP archive roots, cooperative locking/lifecycle, strict conflicts, archive Trash/config behavior, and spec parity counts/timestamps with valid relative links; verify `npm run docs:check` and documentation tests pass.
- [x] 4.2 Refactor MCP archive root/lifecycle integration to remove duplication and simplify boundaries without altering specified behavior; verify `scripts/verify.sh` and `openspec validate --all --strict` pass.
