# Design

## Context

See `proposal.md`. Page and section rename/move services already validate,
rewrite, and roll back transactionally. They are synchronous and return an
`OperationSummary`. The window already has a banner for save failures and toasts
for transient messages.

## Goals / Non-Goals

- **Goals:** observable progress, a non-blocking window, delayed progress bar,
  completion counts, rollback feedback, raw HTML reporting.
- **Non-Goals:** cancellation, progress windows, per-link progress, and
  background operations that survive window closure.

## Decisions

### 1. Progress callbacks belong to the operation engine

`_OperationEngine._rewrite_pages` lists the pages once, calls the optional
progress callback after each page as `(done, total)`, and returns the changed
link count, unmanaged count, and human-readable unmanaged details. The public
`RenamePage`, `MovePage`, `RenameSection`, and `MoveSection` services accept a
keyword-only `progress` callback and pass it through. Previews do not report
progress because they are short-lived dialog validations.

`OperationSummary.unmanaged_details` stores strings such as
`Home: Projects/Roadmap.md`. Preview and execution use the same traversal, so
their summaries remain equal.

### 2. Rewrites run on a worker thread

The window starts the operation in a daemon thread. The worker calls the
service and posts exactly one completion or failure callback through
`GLib.idle_add`. Progress callbacks also use `GLib.idle_add`, so no GTK call is
made from the worker.

### 3. Progress appears only after three seconds

`_set_operation_busy(busy=True)` schedules a `GLib.timeout_add` for the
configurable `operation_progress_delay` (default 3000 ms). Small operations
finish first, cancel the timeout, and never reveal the bar. Slow operations
reveal a thin `Gtk.ProgressBar` below the header and update its fraction from the
callbacks.

### 4. Busy state disables interaction

While busy, the edit toggle, page menu, search button, new-page button, and
sidebar list are insensitive. Context menus are closed. Completion and failure
both restore sensitivity in the main loop.

### 5. Completion and failure feedback

Success restores the UI, runs the caller's navigation callback, shows
"N links updated in M pages", and presents an `Adw.AlertDialog` listing up to 20
unmanaged raw HTML links when present. Failure restores the UI and reveals the
banner with "Operation failed; changes were rolled back: …". The services have
already rolled back before the failure callback runs.

## Risks / Trade-offs

- **Worker thread plus GTK** → All GTK access stays on the main loop through
  `GLib.idle_add`.
- **Autosave before rewrite** → Confirmed operations flush pending edits first;
  a failed flush cancels the operation.
- **Three-second threshold** → Small operations stay silent; the threshold is a
  window property so tests can exercise both paths.
- **No cancellation** → The transactional operation is short-lived; cancellation
  can be added later.
