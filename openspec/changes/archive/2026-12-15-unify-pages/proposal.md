# Proposal

## Why

Cartapacio currently models folders and Markdown files as different things in the scanner, sidebar, and editor. In a page-based notebook every item is a page that may have subpages, so selecting a folder should open its page just like selecting a note. Unifying the model removes the dead-end folder placeholder, lets directory-backed pages be written lazily only after an edit, and keeps page hierarchies intact through rename, move, delete, and link rewriting.

## What Changes

- Treat every notebook entry as a **page** with optional subpages using a folder-note layout: page `Projects` has its Markdown content in `Projects.md` beside a `Projects/` folder holding its subpages.
- Discover implicit pages for directories that have no sibling `.md` file; directories and same-stem `.md` files merge into one page node in the scanner, sidebar, and editor.
- Opening an implicit page shows an editable draft in the editor. The page file is created only when the user modifies the draft and saves it; opening, navigating away without changes, or discarding never writes a file.
- Track modified state by comparing the editor buffer with the loaded page body so reverting all edits leaves the page unmodified and unsaved.
- Remove the Empty Folder placeholder and the folder-selection special case: every sidebar row is an activatable page row, and selecting any page opens it through the normal unsaved-changes guard.
- Keep existing page lifecycle actions coherent with subpages:
  - Renaming or moving a page moves both its `.md` file and its page folder together, rejects collisions and moves into a descendant, and rewrites relative links to the page and all moved descendants.
  - Deleting a page snapshots and removes its content file and page folder, and the delete toast Undo restores the complete page subtree.
  - Sidebar page context menus expose subpage creation together with Rename…, Move…, and Delete for every page, including implicit directory pages.
- Keep `New Note…` creating a page file and `New Folder…` creating an implicit directory-backed page; slash-separated titles create nested pages whose intermediate folders are implicit pages.
- Allow relative `.md` links to open implicit directory pages and keep link rewriting accurate across subtree renames and moves.
- Preserve existing user-facing "Note" action labels and journal/task workflows unless a later vocabulary change asks to rename them.
- Update README documentation for the page tree, lazy editing, and subtree lifecycle behavior.

### Design principles

```mermaid
flowchart TD
  subgraph SOLID
    P["Single Page abstraction<br/>owns logical path, content path, subpages"]
    S["Notebook scanner<br/>filesystem tree -> Page tree"]
    U["Sidebar/editor UI<br/>consumes Page tree only"]
    M["Page mutation boundary<br/>rename/move/delete subtree"]
    L["Link rewriter<br/>path mapping only"]
    S --> P
    U --> P
    M --> P
    M --> L
  end

  subgraph DRY
    H["Shared page path helper<br/>base path <-> .md file + folder"]
    H --> S
    H --> M
    H --> L
    H --> U
  end

  subgraph KISS
    I["No folder-vs-note branch<br/>one sidebar row kind, one editor flow"]
    D["Implicit page = directory without .md<br/>draft materialized lazily on save"]
    O["Subtree snapshot/move via one<br/>page operation instead of per-file UI cases"]
  end
```

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-workspace`: Folder and Markdown note discovery becomes unified page tree discovery with implicit directory pages and deterministic page ordering.
- `notebook-interface`: Sidebar rows become unified pages; the Empty Folder placeholder is removed and placeholder semantics reflect page-containing notebooks.
- `note-editor`: Selecting any page, including an implicit directory page, opens it in the editor; lazy saving and content-based dirty tracking avoid writing unmodified pages.
- `note-management`: New page/folder creation, unified context menus, and page rename, move, and delete operate on page subtrees with link updates and undo snapshots.
- `markdown-links`: Relative `.md` links resolve to existing files or implicit directory pages, and rename/move rewriting follows all paths in a moved page subtree.

## Impact

- `src/notebook.rs`: unified page tree, implicit page discovery, page path mapping, subtree-aware mutations, and undo snapshots; existing note APIs may be replaced or adapted.
- `src/links.rs`: implicit page target resolution and subtree path rewrite mapping.
- `src/app/sidebar.rs`: single page row model and unified activation/selection mapping.
- `src/app.rs`, `src/app/manage.rs`: draft page editing, lazy save, content-based dirty state, unified context menus, and removal of the Empty Folder placeholder.
- `src/app/tasks_ui.rs`, `src/journal.rs`, `src/preview.rs`: adapt to page paths/titles where needed without changing task or journal behavior.
- `src/note.rs`: draft creation and timestamps on first save.
- `README.md` and existing unit tests for scanner, management, links, and UI helpers.
