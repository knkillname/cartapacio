# Design

## Context

See `proposal.md` for motivation. The current application state that shapes this
design:

- `PreviewView` reports a local link click to `CartapacioWindow` after WebKit
  resolution. `_on_preview_internal` looks up the target node, opens a readable
  attachment when the path is a file, and otherwise shows a "Page not found"
  toast.
- `CreatePage` already validates a parent, refuses collisions, writes the
  contract header through `FileSystemPageRepository`, and lets the window open
  the result in Edit mode.
- `Page.create` derives the H1 from the slug leaf.
- `Autosave` schedules atomic writes and keeps a pending document; flushing is
  already part of navigation and closing.
- There is no editor baseline or Discard control. Leaving Edit mode flushes the
  pending document.
- `SpecialPagesDialog` renders Wanted rows as inert `Adw.ActionRow`s.
- `set_vault` rescans the tree, rebuilds indexes, and closes vault-bound dialogs.
- The preview's relative-link rewrite and Wiki Folder base URI are being landed
  separately; this change relies on those clicks reaching the window instead of
  being dropped by WebKit.

## Goals / Non-Goals

**Goals:**

- Turn a missing internal page target into a real page with one click, from the
  preview or the Wanted pages list.
- Keep creation consistent with the existing page contract and collision rules.
- Make immediate creation reversible through an in-editor Discard control.
- Keep failure paths explicit and leave the vault unchanged when creation or
  discard fails.

**Non-Goals:**

- Creating missing sections or attachments.
- Sanitizing invalid link destinations into different page names.
- Cross-page fragment scrolling.
- A discard history after the user leaves Edit mode.
- Undoing a discarded page through the operation toast.

## Decisions

### One target-creation path

Both entry points call a single window method, `_create_page_for_target(target,
origin)`. The preview passes the resolved path from the clicked URI; the Wanted
pages callback passes `WantedPage.path`. This keeps validation, creation,
navigation, and session markers identical.

Alternative considered: let the preview and the dialog each call `CreatePage`
directly. Rejected because error handling and the edit-session markers would
drift.

### Derive the page from the resolved target, not the link text

The target path is authoritative because it is what the link points at and what
must exist for the link to work. The page name comes from the final path segment
and the H1 comes from `Page.create`. The link label is not available to the
preview policy handler without exposing page DOM, and it may not be a valid page
name.

Relative and root-style destinations are mapped with the existing `_link_key`
logic before validation. A target is eligible only when it ends in `.md` or has
no extension, does not end in `/`, and maps inside the Wiki Folder. Anything
else keeps the existing toast.

### Reuse `CreatePage` and its parent rule

`CreatePage.execute(parent, name)` already enforces the page contract, lazy
namespace creation, and collisions. Missing link targets rarely need a new
parent; when the parent does not exist, creation fails with a readable toast
instead of silently creating a new section. This matches the New Page dialog's
location rule.

Alternative considered: create missing ancestor directories automatically.
Rejected because a typo in a link would silently grow the vault tree with a
mistyped section.

### Session state for Discard

The window keeps three pieces of edit-session state:

- the baseline document text captured when Edit mode begins;
- the slug of a page created during this edit session, if any;
- the key of the node shown before creation, so a discarded new page can return
  to its origin.

The state is cleared when Edit mode ends or when navigation moves to another
node. A page created earlier in the same edit session remains discardable until
the session ends, even after autosave has written it.

### Discard behavior

Discard is a header button, visible only in Edit mode. For an existing page it
cancels pending autosave, writes the baseline back atomically with watcher
suppression, updates the link graph, navigation, category index, and search, and
returns to preview. For a page created in the session it cancels autosave,
deletes the page file directly, rescans, and returns to the origin page or the
nearest surviving parent. A brand-new page has no history worth trashing, and a
direct delete also works in temporary and read-only-trash environments.

Discard does not ask for confirmation: the user explicitly chose that discarding
a brand-new page deletes it. If the baseline write fails, the editor stays open
and the existing save-failure banner explains the problem.

If the file changed on disk while editing, `_conflict_path` is already set.
Discard reveals the conflict review instead of overwriting the external change.

### Wanted rows become actions, not a second editor

`SpecialPagesDialog` gains an `on_wanted(path)` callback. Rows become activatable
and call it. The window creates the page and opens it in Edit mode. Rescanning
closes the Special pages dialog through the existing vault-reset path; reopening
the surface rebuilds the list without the created path.

Alternative considered: keep the dialog open and mark it stale. Rejected because
the existing rescan path already closes vault-bound dialogs, and forcing it to
stay open would add a second refresh path for little benefit.

### Error handling stays in the window

`CreatePage` and `DeletePage` errors are caught at the window boundary and shown
as toasts. The vault is rescanned only after a successful write or delete. The
created or discarded page is never left half-updated in the tree.

## Risks / Trade-offs

- **[Immediate creation surprises the reader]** → The page opens in Edit with a
  visible Discard button, and creation is refused for invalid or colliding
  targets.
- **[A link destination may not be a valid page name]** → The window validates
  the slug and reports the specific problem instead of creating a different
  path that would leave the link broken.
- **[Discard can lose edits]** → The baseline is exactly the document present at
  the start of the edit session, and Discard is the explicit destructive action.
  The button is only present while editing.
- **[Discard races an external edit]** → A pending conflict blocks the write and
  opens the existing review path.
- **[Discarding a new page re-breaks the source link]** → That is the intended
  outcome: abandoning the page returns the link to its wanted state.
- **[`set_vault` is heavy and closes dialogs]** → Acceptable for a single
  explicit creation or discard action; it keeps the tree and indexes coherent.
- **[Invalid huge paths or read-only vaults]** → `Slug`, `CreatePage`, and the
  repository reject them before any file changes; the window shows the error.

## Migration Plan

No vault format or schema change. Existing pages and links are untouched until
the reader activates a missing target or Discard. Rollback is deleting the new
page (or using Discard) and reverting the application code; no data migration is
needed.
