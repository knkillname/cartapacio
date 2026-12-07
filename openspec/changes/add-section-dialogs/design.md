# Design

## Context

See `proposal.md`. `RenameSection` and `MoveSection` already move section
directories and rewrite links. The dialogs need exact previews and destination
selection.

## Goals / Non-Goals

- **Goals:** section previews, rename/move dialogs, validation, collision
  refusal, execution, rescan, toast, section-only actions.
- **Non-Goals:** deleting sections, drag-and-drop, undo, and section creation.

## Decisions

### 1. Preview shares the engine and rewriter

`_OperationEngine.preview_section` scans, validates the source, destination
parent, and collision, builds the same page/asset/directory maps as
`move_section`, and runs `LinkRewriter` over every page in memory. It never
writes or changes an H1. `RenameSection.preview` and `MoveSection.preview`
compute the destination and delegate, so preview and execute agree.
`tests/integration/test_section_preview.py` asserts dataclass equality.

### 2. One dialog, two modes

A single section dialog builder takes `rename` or `move`:

- Rename shows a prefilled name entry and a path preview.
- Move shows an `Adw.ComboRow` with the root (when not already there) and every
  section except the current parent and the source/nested sections.

Both modes share a header with Cancel and a suggested confirm button, plus
impact and error labels.

### 3. Validation

Rename validates the name with `PageName`, rejects the unchanged name, and
rejects case-insensitive collisions with existing rows. Move rejects a missing
destination and lets the service refuse deeper collisions. Any preview failure
disables the confirm button and shows the reason.

### 4. Execute and reload

Confirming runs the section service, closes the dialog, rescans with
`set_vault`, navigates to the new section path, and shows a toast with page and
link counts. The service already rewrites descendants and preserves H1s.

### 5. Section-only actions

`win.rename-section` and `win.move-section` are no-ops for pages and empty
selections. The existing section and row context menus now reach real actions.

## Risks / Trade-offs

- **Full in-memory rewrite per keystroke/selection** → Vaults are small;
  debouncing can be added later.
- **Root handling** → A root section does not offer the root as a destination;
  only other sections are shown.
- **No undo** → Change 36 can layer undo on the preview summary.
- **ComboRow needs a list box** → The destination row is wrapped in a
  `.boxed-list` to satisfy Adwaita.

## Migration Plan

No data migration. Additive previews and dialogs.
