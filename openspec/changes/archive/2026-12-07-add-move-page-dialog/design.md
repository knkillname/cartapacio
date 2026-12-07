# Design

## Context

See `proposal.md`. `MovePage` already moves the page file and namespace and
rewrites links. The dialog needs an exact preview and a destination picker.

## Goals / Non-Goals

- **Goals:** exact preview, destination picker, validation, execution, rescan,
  toast, page-only action.
- **Non-Goals:** drag-and-drop, section moves, undo, and cross-vault moves.

## Decisions

### 1. Preview shares the engine and rewriter

`_OperationEngine.preview_move_page` scans, validates the source, destination
parent, and collision, builds the same `LinkTargetMap`, and runs
`LinkRewriter` over every page in memory. It does not rename any H1. The result
therefore matches `execute`; the integration test asserts dataclass equality.

### 2. Destination picker

The `Adw.ComboRow` lists the root when the page is not already at the root, plus
every section except the current parent and any section equal to or below the
source slug. The first entry is the default.

### 3. Dialog layout

The `Adw.Dialog` uses a header with Cancel and a suggested Move, a destination
combo, a dim path preview, an impact summary, and an error label. Move stays
insensitive when no valid destination exists or the preview fails.

### 4. Execute and reload

Move closes the dialog, runs `MovePage.execute`, rescans with `set_vault`,
navigates to the new slug, and shows a toast with page, link, and unmanaged
counts. The service already performs rollback on failure and preserves H1s.

### 5. Page-only action

`win.move-page` is a no-op for sections or no selection.

## Risks / Trade-offs

- **Full in-memory rewrite per selection** → Vaults are small; debouncing can be
  added later.
- **Excluding current and nested destinations** → Prevents no-op and unsafe
  moves; the service still validates.
- **No drag-and-drop** → The dialog is the keyboard-accessible alternative.

## Migration Plan

No data migration. Additive preview and dialog.
