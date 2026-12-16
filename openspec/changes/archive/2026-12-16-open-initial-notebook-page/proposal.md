# Proposal

## Why

Opening a notebook currently lands on the page-selection placeholder or the empty-notebook placeholder instead of a usable page. A Cartapacio notebook should behave like a notebook with a namesake home page: when the user opens a folder, they expect the page named after that folder to open immediately. If that page does not exist yet, opening the notebook should start a new page for it in Edit view instead of making the user create one manually.

## What Changes

- Resolve an initial page whenever a notebook becomes active through opening, creating, or restoring the last notebook: honor a valid readable configured `initial_page` from `cartapacio.toml` first, then prefer a top-level page whose base name matches the notebook folder name, falling back to the folder name's slugified page name or a page whose own name slugifies to the same value.
- Create the default `cartapacio.toml` for a newly created notebook alongside its initial page, and show a toast with namesake fallback if configured initial-page selection is invalid or unavailable.
- Open an existing matching content page in Read view, keeping its normal page-selection, sidebar, and history behavior. A matching directory-backed implicit page continues to open as an Edit draft without writing a file.
- When no matching page exists, create a regular top-level page titled with the notebook folder name in the notebook root, with its leading Markdown H1, rescan the notebook, and open it in Edit view with the title field focused.
- If initial page creation fails, show non-disruptive feedback and leave the notebook usable with its normal placeholder page.
- Reuse the core notebook name-matching helper and existing page creation, loading, and navigation paths rather than adding a parallel notebook model or manifest.
- Update the user guide and affected OpenSpec capability specifications.

### Design overview

```mermaid
classDiagram
    direction LR
    class Notebook {
        +root: PathBuf
        +pages: Vec~Page~
        +initial_page_base() Option~PathBuf~
    }
    class InitialPageFlow {
        +openInitialPage(notebook)
        +openExisting(pageBase)
        +createMissingPage(notebookName)
    }
    class PageCreator {
        +create_note(root, parent, title, now)
    }
    class PageOpener {
        +open_note_inner(path, recordHistory, initialMode)
    }
    class Sidebar {
        +refresh_sidebar()
    }
    class Documentation {
        +docs/user-guide/notebooks.md
    }
    Notebook --> InitialPageFlow : resolves namesake page
    InitialPageFlow --> PageOpener : opens existing or implicit draft
    InitialPageFlow --> PageCreator : creates missing titled page
    InitialPageFlow --> PageOpener : opens new page in Edit
    InitialPageFlow --> Sidebar : refreshes active selection
    InitialPageFlow --> Documentation : behavior documented
```

```mermaid
sequenceDiagram
    actor User
    participant Shell as ShellUi
    participant Core as Notebook
    participant Creator as create_note
    participant Opener as open_note_inner
    User->>Shell: Open, create, or restore notebook
    Shell->>Core: initial_page_base()
    alt Matching page exists
        Core-->>Shell: Some(base)
        Shell->>Opener: open matching page
        Opener-->>User: Read view or implicit Edit draft
    else No matching page
        Core-->>Shell: None
        Shell->>Creator: create page titled with folder name
        Creator-->>Shell: relative content path
        Shell->>Shell: rescan notebook
        Shell->>Opener: open new page in Edit
        Opener-->>User: Edit view with title focused
    end
```

The core notebook model owns namesake matching (single responsibility), the shell coordinates one initial-page flow (KISS), and page creation and opening reuse the existing `create_note`, `open_note_inner`, rescan, sidebar, and history paths instead of duplicating them (DRY/SOLID).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-workspace`: opening, creating, or restoring a notebook now resolves and opens its initial namesake page, or creates that new page when absent.
- `note-editor`: a missing initial notebook page opens in Edit mode with its title field focused.

## Impact

- Adds namesake matching to `src/notebook.rs` with tests in `src/notebook/tests.rs`.
- Adds a UI-independent initial-page planner in `src/initial_page.rs` with tests for configured, existing, slugged, implicit, missing, malformed, and restored scenarios.
- Updates notebook application flow in `src/app/pages.rs` to open or create the initial page from the planner result.
- Updates `docs/user-guide/notebooks.md` and the modified capability delta specifications.
- This change adds no new dependencies or note-format changes; the optional `cartapacio.toml` file and default new-notebook template follow the notebook-configuration capability. A missing namesake page is created as an ordinary page only when its notebook is opened.
