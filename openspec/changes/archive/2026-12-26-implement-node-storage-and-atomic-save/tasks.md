# Tasks

## 1. Node storage adapter and platform roots

- [x] 1.1 Implement `src/electron/main/adapters/node-storage.ts` and `platform-paths.ts` with atomic/exclusive writes, fsync/mode preservation, baselines/hashes, containment/symlink checks, rename/copy/remove, and Linux XDG/macOS root resolution.
- [x] 1.2 Run the shared StorageAdapter contract suite against NodeStorageAdapter and add tests for permissions, failure cleanup, no temp artifacts, symlink/traversal rejection, directory rename/remove, and platform paths.

## 2. Documentation update

- [x] 2.1 Record Node storage/atomic write implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify adapter path/atomic helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
