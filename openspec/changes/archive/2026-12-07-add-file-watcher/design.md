# Design

## Context

See `proposal.md`. The scanner already defines the vault-relative path model.
The watcher reports paths, not pages, so deleted and temporarily invalid files
still produce events.

## Goals / Non-Goals

- **Goals:** recursive Gio monitors, event classification, debounce, drain,
  self-write suppression, hidden/symlink filtering.
- **Non-Goals:** UI banners, search-index updates, reload scheduling, and
  content hashing.

## Decisions

### 1. Port buffers batches

`FileWatcher` exposes `start(callback)`, `stop()`, `drain()`, and
`suppress(path)`. The callback receives a tuple of events. `drain` flushes
pending events immediately and returns everything not yet drained, which makes
tests deterministic.

### 2. Gio monitors per directory

`GioFileWatcher` creates one `Gio.FileMonitor` per non-hidden directory using
`WATCH_MOVES`, connects `changed`, and stores the handler id. A created
directory adds monitors recursively; deleted or moved-out directories cancel
their monitors. Symbolic links and hidden components are skipped.

### 3. Event mapping

- `CREATED` -> created
- `CHANGED` / `CHANGES_DONE_HINT` / `ATTRIBUTE_CHANGED` -> modified
- `DELETED` / `MOVED_OUT` -> deleted
- `RENAMED` / `MOVED` / `MOVED_IN` -> moved

A path can appear several times in one burst; the batch preserves arrival order.

### 4. Debounce

Events collect in a list and schedule a `GLib.timeout_add` flush after the
debounce interval. The callback receives one tuple. `drain` cancels a pending
timeout and flushes immediately.

### 5. Self-write suppression

`suppress(path)` records a short expiry for the path. Events during that window
are discarded; after it expires, later external changes surface normally.

## Risks / Trade-offs

- **Gio event semantics vary by filesystem** → Tests use the real Gio monitor
  and accept either CHANGED family for modifications.
- **Debounce uses the GLib main context** → Production has a running loop;
  `drain` provides a synchronous path for tests.
- **Moved events may arrive as delete+create on some systems** → Both mappings
  are documented.
- **One monitor per directory** → Simple and portable; very deep trees use more
  descriptors.

## Migration Plan

No data migration. Additive port and adapter.
