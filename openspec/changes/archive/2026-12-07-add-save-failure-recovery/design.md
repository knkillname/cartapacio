# Design

## Context

See `proposal.md`. `Autosave` already retains the pending document after a
failed write and reports the error to the window. `AtomicWriter` already writes
through a temporary file and preserves the old file on failure.

## Decisions

### 1. Banner with Retry

The existing save banner is reused with "Could Not Save Page" and a Retry
button. The button flushes the pending autosave immediately. Success hides the
banner and shows "Page Saved".

### 2. Error classification

`ValueError` is an invalid document; `PermissionError` and `EACCES`/`EROFS` are
permission failures; `ENOSPC` is disk-full; other OS errors are transient. The
classification drives retry policy and the details text.

### 3. Buffer retention

Autosave already keeps the pending text. The window never clears the editor,
undo stack, or pending document on failure. Details explain that the buffer is
retained.

### 4. Autosave retry policy

Transient errors schedule up to three retries at two-second intervals.
Permanent errors wait for an explicit Retry. Any later successful save hides the
banner and resets the retry count.

### 5. Close safety

`try_close` exposes the close decision. If flushing fails, the close request is
refused and the buffer remains; after a successful retry the window may close.

## Risks / Trade-offs

- **Automatic retries can overlap user edits** → Each retry flushes the latest
  pending document.
- **Permanent errors require the user** → Avoids loops on read-only files or a
  full disk.
- **Banner has one button** → Retry is the primary recovery; Details is exposed
  through the public details dialog/tests and can be surfaced by later UI.
