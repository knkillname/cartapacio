# Design

## Context

See `proposal.md`. `RenamePage` already performs the transactional rename and
link rewrite. The dialog needs an exact preview and must not mutate until the
user confirms.

## Goals / Non-Goals

- **Goals:** exact impact preview, prefilled dialog, validation, collision
  refusal, execute, rescan, toast.
- **Non-Goals:** undo, moving between sections, section rename, and link editing.

## Decisions

### 1. Preview shares the engine and rewriter

`_OperationEngine.preview_rename` scans the old tree, validates the source,
destination parent, and collision exactly like `rename_page`, builds the same
`LinkTargetMap`, and runs `LinkRewriter` over every page in memory. It renames
the source H1 in memory and counts changes and unmanaged HTML. Nothing is
written. `RenamePage.preview` computes the destination and delegates.

Because both paths use the same maps and rewriter, the preview summary equals
the executed summary; the integration test asserts dataclass equality.

### 2. Dialog layout

The `Adw.Dialog` uses an `Adw.ToolbarView` with Cancel at the start and a
suggested Rename at the end. The body contains a prefilled name entry, a path
preview, a dim impact summary, and an error label.

### 3. Positive validation

Each change revalidates:

- `PageName` rejects spaces, slashes, and non-NFC text.
- The name must differ from the current leaf.
- A case-insensitive lookup over sidebar keys, excluding the source itself,
  rejects collisions.
- A preview failure (for example a race or invalid destination) disables
  Rename and shows the reason.

### 4. Execute and reload

Rename closes the dialog, runs `RenamePage.execute`, rescans with `set_vault`,
navigates to the new slug, and shows a summary toast that includes the page,
link, and unmanaged counts. A failure keeps the dialog open and shows the
error; the service's transaction already guarantees no partial filesystem
changes.

### 5. Page-only action

`win.rename-page` is a no-op for sections or no selection. The page menu item
remains in the shared page menu.

## Risks / Trade-offs

- **Full in-memory rewrite on every keystroke** → Vaults are small; debouncing
  can be added if needed.
- **Self-collision check uses the live sidebar keys** → Matches the scanner's
  case rules for the current tree.
- **No undo yet** → Change 36 can layer undo on the same summary.
- **Impact counts include unmanaged HTML** → Users see what the rewriter will
  leave alone.

## Migration Plan

No data migration. Additive preview and dialog.
