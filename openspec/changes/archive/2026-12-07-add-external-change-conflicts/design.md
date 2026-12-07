# Design

## Context

See `proposal.md`. `GioFileWatcher` already debounces recursive events and
supports suppression. The window has autosave, a banner stack, and page
navigation.

## Decisions

### 1. Watcher lifetime follows the vault

`set_vault` stops any existing watcher and starts one for the resolved vault.
Closing the window stops it. Rewrite operations stop it before their worker runs
and restart it on failure or after the success rescan.

### 2. Clean pages reload, dirty pages ask

The watcher hands debounced `FileEvent` batches to the window. When the current
page path changed and `Autosave.pending` is empty, the page is re-read and the
editor/preview update silently. When edits are pending, autosave is cancelled to
prevent an accidental overwrite, and the persistent conflict banner appears.

### 3. Conflict review

The banner's Review action presents an `Adw.AlertDialog` with Cancel first, then
Keep Mine and Reload. Reload replaces the buffer from disk. Keep Mine writes the
local buffer explicitly and suppresses the resulting watcher event. Cancel keeps
the banner and buffer.

### 4. Invalid pages leave the tree

If the current file cannot be read as a page, the window rescans, clears the
current node, shows the no-selection state, and reveals a persistent banner
explaining that the file is no longer a valid page.

### 5. Self-write suppression

`_save_document` suppresses the page path before writing. Rewrite operations
stop the watcher for their duration. This prevents the application's own writes
from producing conflict banners.

### 6. Read-only feedback

When the vault directory or current page file is not writable, a read-only
banner is revealed and the edit toggle is disabled. Section views hide the
banner.

## Risks / Trade-offs

- **Watcher debounce timing** → Tests pump the GLib loop and wait for state.
- **Autosave cancellation on conflict** → The editor buffer remains the source
  of truth until the user chooses.
- **Rewrites stop the watcher briefly** → External edits during a rewrite are
  picked up by the rescan or a later event.
- **Invalid pages are not deleted** → The window only removes them from the
  tree; the file stays for the user to repair.
