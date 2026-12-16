# Proposal

## Why

Cartapacio currently opens pages in the raw Markdown editor and treats the rendered page as a temporary preview, even though autosave already removes the need for an explicit editing commit. That makes the app feel like a Markdown source editor first and a notebook second, and leaves the rendered reading experience—the primary way people use pages in a local notebook—behind a toggle. The page's rendered view should be the default surface, with Markdown editing as a deliberate secondary mode.

## What Changes

- Make the rendered page the primary Read view: existing pages, journal entries, sidebar selections, link targets, and history navigation open in Read with a static page title heading and rendered Markdown body.
- Replace the preview toggle with explicit Read/Edit modes controlled by a visible labelled header-bar button: pencil + `Edit` in Read and check + `Done` in Edit, with accessible names, header-capitalized tooltips, and `Ctrl+E` toggling the mode.
- Make the page title editable only in Edit; Read displays it as a heading. New notes, implicit directory drafts, and newly created journal entries open in Edit, while existing journal entries open in Read.
- Flush pending body and title changes before leaving Edit; if the flush fails, stay in Edit with the existing save-failure banner and Retry action.
- Reset to Read when navigating to another page from Edit, but preserve the current mode when the open page is renamed or moved in place.
- Give the Read view an accessible name (`Page content`) while keeping selectable text, keyboard scrolling, clickable links, underline cues, and Return link activation.
- Update copy and specifications that still describe a preview toggle or opening existing pages in the editor.
- **BREAKING**: existing pages now open in the rendered Read view instead of the Markdown source editor, and the title field is no longer visible outside Edit mode.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: read-first default mode, explicit Read/Edit controls and shortcut, title editing only in Edit, flush-on-Done behavior, mode transitions, and accessible read view/editor controls.
- `markdown-links`: links are interactive in the Read view, and internal links to implicit directory pages open that page in Edit mode.
- `journal`: newly created journal entries open in Edit while existing entries open in Read.

## Impact

Affects the GTK shell and input wiring (`src/app.rs`, `src/app/preview_view.rs`, `src/app/properties.rs`, `src/app/manage.rs`, `src/app/journal_ui.rs`), user-facing documentation (`README.md`), and the `note-editor`, `markdown-links`, and `journal` specifications. No new dependencies, Markdown parser changes, renderer changes, autosave semantics, or on-disk format changes are required.

## Design overview

```mermaid
classDiagram
    direction LR
    class PageShell {
      +openPage(path)
      +openCreatedPage(path)
      +enterEdit()
      +finishEdit() bool
      +resetToRead()
    }
    class PageViewMode {
      <<enumeration>>
      Read
      Edit
    }
    class AutosaveCoordinator {
      +flushPendingChanges() bool
      +showFailureBanner()
    }
    class MarkdownRenderer {
      +renderDocument(markdown) PreviewDocument
    }
    class ReadView {
      +showTitle(title)
      +render(document)
      +accessibleLabel("Page content")
    }
    class EditView {
      +showTitleEntry(title)
      +showSource(markdown)
      +focusForCreation()
    }
    class LinkNavigator {
      +activateLink(destination)
    }

    PageShell --> PageViewMode : owns one mode
    PageShell --> AutosaveCoordinator : flushes before leaving Edit
    PageShell --> MarkdownRenderer : reuses for Read
    PageShell --> ReadView : shows in Read
    PageShell --> EditView : shows in Edit
    ReadView --> LinkNavigator : reuses link activation
```

The design keeps one small mode owner in `PageShell` (single responsibility), reuses the existing autosave flush gate, Markdown renderer, and link activation paths rather than duplicating preview behavior (DRY), and models the interaction as one explicit two-state machine with no new persistence or concurrency concepts (KISS/SOLID).

```mermaid
stateDiagram-v2
    [*] --> Read: open existing page
    [*] --> Edit: create note, journal, or draft
    Read --> Edit: Edit button or Ctrl+E
    Edit --> Read: Done or Ctrl+E after successful flush
    Edit --> Edit: Done when flush fails
    Read --> Read: navigate to another page
    Edit --> Read: navigate to another page after flush
    Edit --> Edit: rename or move open page in place
```
