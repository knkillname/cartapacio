# Proposal

## Why

The Electron host needs the real StorageAdapter implementation with POSIX-safe atomic writes, conflict baselines, canonical path/symlink containment, permission preservation, content hashes, and platform-aware app roots (Linux XDG preservation, macOS app paths). This is the foundation for reliable local writing and every notebook operation.

## What Changes

- Implement `NodeStorageAdapter` over a workspace/app root: directory listing and lstat-based stat/kind, bounded reads, SHA-256 hashing/baselines, exclusive first writes, atomic sibling-temp writes with fsync file+parent and mode preservation, exclusive hard-link first-write semantics, dir/file rename, copy, remove/tree, and cleanup on failure.
- Implement platform root resolution: Linux XDG config/state/data/cache paths (backward compatible), macOS/other userData/cache roots, and lazy directory creation for app roots.
- Enforce canonical containment, hidden/traversal rejection, symlink rejection on mutations/reads, and cleanup of created parent directories on failed writes.
- Run the shared StorageAdapter contract suite plus permission/fsync/failure/symlink/path tests.

No spec-level behavior changes.
