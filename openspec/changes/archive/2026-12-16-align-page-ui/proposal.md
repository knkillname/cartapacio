# Proposal

## Why

Cartapacio now models every notebook entry as a page, but several UI actions and labels still speak in the old "note" and "folder" vocabulary. The main menu still offers `New Folder…` even though folders are implicit pages and pages can be created directly, and dialogs, menus, placeholders, and toast messages mix "note", "folder", and "page" for the same concept.

## What Changes

- Remove `New Folder…` from the main menu and its window action and dialog; pages are created through `New Page`, and subpages through the sidebar `New Subpage` action.
- Rename remaining user-facing actions, tooltips, accessible names, dialogs, empty states, and error/toast messages to page-first terminology: `New Page`, `Page Menu`, `New Subpage`, `Rename Page`, `Move Page`, `Page deleted`, and page-oriented error feedback.
- Clarify the empty notebook placeholder with page creation guidance and a `New Page` action instead of telling the user to add folders or files externally.
- Update the page menu, task guidance, About description, README usage documentation, and specifications to match the unified page model.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-interface`: remove `New Folder…` from the primary menu, add the empty-notebook `New Page` action, and require consistent page-first UI vocabulary.
- `note-management`: remove the folder-creation workflow, rename context-menu and dialog labels, update page action menu names and deletion toast, and keep validation feedback inline.
- `note-editor`: rename `New Note` flow references to `New Page` and keep implicit drafts opening in Edit view.

## Impact

- Affects `src/app.rs`, `src/app/manage.rs`, `src/app/tasks_ui.rs`, `README.md`, and the `notebook-interface`, `note-management`, and `note-editor` specifications.
- No filesystem layout, core notebook mutation API, Markdown format, or preference format changes are required.

## Design overview

```mermaid
flowchart LR
  subgraph UI["GTK shell"]
    Menu["Main menu\nOpen/New Notebook, Journal, Preferences, About"]
    Header["Header actions\nNew Page and Page Menu"]
    Placeholder["Empty notebook\nNew Page action"]
    Context["Sidebar page menu\nNew Subpage, Rename, Move, Properties, Delete"]
  end
  subgraph Model["Core page model"]
    Pages["Unified pages\ncontent file + subpage folder"]
  end
  Menu --> Pages
  Header --> Pages
  Placeholder --> Pages
  Context --> Pages
```

The change keeps one page vocabulary at every UI boundary (single responsibility), removes the duplicate folder-creation command rather than translating it into a second page-creation path (DRY), and preserves the existing immediate page creation and management flows without adding dialogs or state (KISS).
