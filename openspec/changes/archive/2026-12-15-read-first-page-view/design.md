# Design

## Context

See `proposal.md` for motivation and the delta specs for exact behavior. The current shell in `src/app.rs` models the content surface with `ViewMode::{Editor, Preview}`. It initializes to `Editor` at startup, in `apply_notebook`, in `set_note_state`, and after deleting the open page; `toggle-preview` renders the editor buffer into a read-only `GtkTextView` through the existing `preview` library and `src/app/preview_view.rs` tag/link helpers. The header button is icon-only with tooltips `Preview Markdown` / `Edit Markdown`. The title is an always-visible `GtkEntry` that commits inline renames, and the completed-but-not-yet-archived `inline-page-header-autosave` change supplies debounced autosave, `flush_pending_changes()`, the save-failure banner, and inline title requirements.

The GNOME HIG supports this change: header bars should update controls with mode changes; a dedicated Edit button with a corresponding Done button fits a secondary editing task; visible icon-plus-label header buttons are styled by libadwaita; `Ctrl+E` is the HIG's example shortcut for editing; and primary header controls require tooltips and accessible names.

## Goals / Non-Goals

**Goals:**

- Make Read the default and primary page surface while keeping Edit temporary, explicit, and content-preserving.
- Reuse the existing Markdown parser/renderer, read-view link controllers, autosave flush gate, and page-change remapping rather than adding parallel paths.
- Keep mode transitions deterministic across sidebar/history/link navigation, creation flows, journal creation, and in-place page rename/move.
- Present title editing only in Edit and make Read a proper static document view.

**Non-Goals:**

- No Markdown parser, renderer style, link resolution, autosave timing, or on-disk format changes.
- No WYSIWYG editing, live side-by-side preview, split view, or scroll-position synchronization between source and rendered text.
- No new persistence of view mode across app launches or per-page mode memory.
- No changes to task view, properties dialog content, sidebar row semantics, or notebook scanning.

## Decisions

### Architecture overview

```mermaid
classDiagram
    direction LR
    class PageShell {
      +openPage(path, mode)
      +enterViewMode(mode)
      +toggleEdit()
      +applyViewModeWidgets(mode)
      +renderReadView()
    }
    class ViewMode {
      <<enumeration>>
      Read
      Edit
    }
    class AutosaveCoordinator {
      +flushPendingChanges() bool
    }
    class ReadView {
      +showTitle(title)
      +render(PreviewDocument)
    }
    class EditView {
      +showTitleEntry(title)
      +showSource(markdown)
    }
    class PreviewRenderer {
      +renderDocument(markdown) PreviewDocument
    }

    PageShell --> ViewMode : owns
    PageShell --> ReadView : shows in Read
    PageShell --> EditView : shows in Edit
    PageShell --> PreviewRenderer : reuses
    PageShell --> AutosaveCoordinator : flushes before Read
```

### 1. Mode model and navigation transitions

Replace the UI mode enum with `ViewMode::{Read, Edit}` and rename the window action from `win.toggle-preview` to `win.edit-page` bound to `<Control>e`. The existing `editor_stack` keeps its two children, but the rendered child becomes the default Read surface.

Centralize transitions in `ShellUi` helpers instead of scattering `set_visible_child_name` calls:

- Opening an existing readable `.md` page loads the note, loads the body into the editor buffer, renders the buffer into the preview/read buffer, and shows the Read child.
- Opening an implicit directory draft and creating a new note open Edit explicitly. `New Note` focuses the title field after opening Edit; implicit folder drafts already take the draft branch in `open_note_inner`.
- Journal opening uses the existing `JournalOpen.created` flag: newly created entries request Edit, while existing entries open in Read. `open_relative_note` grows an explicit initial-mode parameter (or an `open_relative_note_with_mode` helper) so creation callers opt into Edit without changing default navigation.
- Rename preserves the current mode because `finish_inline_page_change` already avoids resetting it. Move currently reopens the mapped page through `open_relative_note`; capture the current mode before reopening and restore it so moving the open page in place stays in Edit or Read as it was.
- Errors and placeholder pages do not need a meaningful mode; reset stored mode to Read when clearing the selection.

Alternative considered: remembering mode globally or per page. Rejected because the user-visible model is read-first per page; navigation to another existing page always lands in Read, and Edit is a temporary mode.

### 2. Edit/Done header control and shortcut

Build one header button with `gtk::Button` and `adw::ButtonContent`, receiving a normal toolbar-style icon-plus-label appearance:

- Read: `document-edit-symbolic` + `Edit`, tooltip `Edit Markdown`, accessible name `Edit Page`.
- Edit: `object-select-symbolic` + `Done`, tooltip `Finish Editing`, accessible name `Done Editing`.

Add `object-select-symbolic` to the bundled/fallback icon checks. Keep the button visible whenever a note page is active and Tasks is not showing, replacing the existing preview button in the same header slot. Give the button the `win.edit-page` action and attach `Ctrl+E` to that action in `build_ui`.

Entering Edit shows the editor child and keeps the existing editor buffer content untouched; it does not clear or reload the buffer. Leaving Edit calls the existing `flush_pending_changes()` gate. If the flush returns false, stay in Edit; the existing banner already displays the failure and Retry action. If it succeeds, render the editor buffer into the Read view and show it. This makes Done and `Ctrl+E` obey the same save-safety invariant as page navigation and window close.

Alternative considered: a linked Read/Edit toggle or `AdwViewSwitcher`. Rejected because HIG discourages linked header buttons and view switchers are for equivalent flat views, not a primary reading surface with secondary editing.

### 3. Read view, static title, and title editing

The note page keeps one title area with two presentations:

- Read view uses a static `GtkLabel` styled with the existing `title-2` class and margins, showing the resolved display title (`page_display_title` rules, including `Unnamed Page N` for untitled pages) as a heading. The title entry and title validation label are hidden.
- Edit view shows the existing inline `GtkEntry`, placeholder, validation label, and commit/Esc/focus-loss behavior from `inline-page-header-autosave`.

When a title commit succeeds, update both the entry and the Read heading source so returning to Read shows the renamed title. When entering Read, resolve the heading from current note state (after any pending title commit/flush) rather than relying on entry placeholder text.

The Read view is an accessible reading surface: give it the accessible label `Page content`, keep it non-editable and selectable, keep keyboard scrolling/selection, and move focus to it after entering Read when appropriate. Existing link event controllers continue to apply because they are attached to the same read-only `GtkTextView`; no second link-handling path is introduced.

Title editing cleanup: `properties.rs` currently returns focus to the title entry after closing Properties for the open page. Change that target to be mode-aware—focus the title entry in Edit, otherwise focus the Read view or note menu button—so closing Properties in Read never tries to focus a hidden widget. Likewise `focus_title_entry()` is only called after switching to Edit.

### 4. Flow and reuse

All rendering continues through `parse_markdown` → `render_document` → `apply_preview` on the editor buffer. The preview library remains unchanged. The UI naming changes from preview to Read/Edit, while internal renderer naming may remain `preview` to avoid a broad rename unrelated to behavior; UI module/widget names can be clarified where churn stays small.

Mode transitions are driven by one small set of shell methods and existing open helpers, keeping a single source of truth for whether a page opens as Read or Edit. That avoids duplicating autosave, rendering, link activation, and page-open logic (DRY), keeps each helper focused on one transition (single responsibility), and avoids new state beyond the existing mode enum (KISS).

## Risks / Trade-offs

- **Header crowding at 1024×600 with labelled Edit/Done** → Keep the control in the existing preview slot, ensure the window title can truncate, and verify visually at 1024×600 and narrow widths; all controls must remain reachable and tooltips/accessible names intact.
- **Properties dialog focus targets a hidden title field in Read** → Use a mode-aware focus target after dialog close and verify keyboard-only focus flow from Read and Edit.
- **Move/rename unexpectedly switching mode** → Capture and restore mode across in-place page changes, with explicit checks from both Read and Edit.
- **Done failure appears to block leaving Edit** → Keep the persistent save-failure banner with Retry visible and retain `Ctrl+S`; this matches the existing flush gate and prevents silent loss.
- **Stale automatic specs until the previous change is archived** → This change layers on the complete `inline-page-header-autosave` change; archive that change before archiving this one so its added inline-title requirement exists before this delta modifies it.
- **Rendering large notes synchronously on mode switch** → Reuse the current preview render path; no new performance behavior is introduced.

## Migration Plan

No on-disk or notebook-format migration is required. Existing Markdown and journal files remain readable and writable. Rollback is a code revert to the preview-toggle shell. During OpenSpec archiving, archive `inline-page-header-autosave` first, then this change, so the delta requirements apply cleanly to the main `note-editor` specification.
