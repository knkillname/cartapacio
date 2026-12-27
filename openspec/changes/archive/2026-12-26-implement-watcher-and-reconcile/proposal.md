# Proposal

## Why

External editors, Git, and Syncthing change notebook files while the app is open. The host needs a debounced recursive watcher with own-write echo suppression and overflow fallback, plus a reconcile use case that refreshes the scanned page tree and disposable index without stealing focus or overwriting dirty editor state.

## What Changes

- Implement core reconcile: rescan through StorageAdapter with metadata reuse, rebuild/update the persistent index snapshot using stat/hash/title/normalized text, and expose changed paths + snapshot.
- Implement `NodeFileWatcher` using recursive fs.watch with a safe fallback, debounced/coalesced batches, hidden/temp filtering, created/changed/deleted classification, own-write suppression, overflow/full-reconcile fallback, and unsubscribe cleanup.
- Add real-filesystem watcher tests for external create/change/delete, debounce coalescing, echo suppression, and reconcile updating titles/index.

No spec-level behavior changes.
