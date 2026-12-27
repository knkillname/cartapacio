# Proposal

## Why

Users must edit raw Markdown in Edit view with an inline title, explicit saving (Done/Ctrl+S/leaving), conflict detection with reload/overwrite/cancel, persistent save/conflict banners with Retry, and crash-recovery snapshots with a deliberate Review flow. No debounce autosave is allowed and failed saves must preserve editor content and keep windows open.

## What Changes

- Implement CodeMirror 6 basic raw-Markdown editor with line wrapping, scoped undo/redo history, external draft synchronization, and Ctrl+S/Ctrl+E handling.
- Extend notebook store with baseline/draft/saved state, dirty computation, explicit save/flush, conflicts/reload/overwrite/recreate/cancel state, persistent save/conflict banners, recovery snapshot debounce/list/restore/discard, and flush-before-navigation/close guard.
- Implement EditView with inline title commit on Return/blur, Escape revert, collision inline error, empty-title placeholder; ConflictDialog HIG button order; RecoveryDialog/banner; wire Done/Edit mode toggle, Done header-only policy, and close handshake in App.
- Extend service save result metadata and missing-file force recreate; add component/store/service tests.

No spec-level behavior changes (implements adapted specs).
