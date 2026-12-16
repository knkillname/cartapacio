# Design

## Context

`ShellUi::apply_notebook` installs a scanned notebook, clears the editor and history, and shows either the page-selection placeholder or the empty-notebook placeholder. The core `Notebook` model already stores the canonical root and top-level pages, and page creation/opening already exist through `notebook::create_note` and `ShellUi::open_note_inner`. Opening a notebook should choose a page immediately instead of waiting for the user to select or create one. The notebook-configuration capability also allows an optional `cartapacio.toml` with a valid `initial_page` to take precedence and creates a default commented configuration file for new notebooks.

## Goals / Non-Goals

**Goals:**

- Open a configured `initial_page` when valid and readable, otherwise open the top-level page whose name matches the active notebook folder whenever a notebook becomes active.
- Support notebooks whose folder names contain spaces, punctuation, or mixed case by matching both the exact folder name and its slugified page form.
- Reuse existing page creation/opening behavior when the namesake page is missing, with a leading H1 and Edit mode.
- Keep matching and initial-page planning UI-independent and covered by core unit tests.

**Non-Goals:**

- No automatic creation of extra pages beyond the single namesake initial page.
- No changes to note format, YAML metadata, link rewriting, preferences, or sidebar structure.
- No new notebook manifest, hidden index, or persisted "last page" state beyond the optional `cartapacio.toml` owned by notebook-configuration.
- No changes to explicit sidebar selection, history navigation, or New Page behavior.

## Decisions

### 1. Resolve the namesake page in the core `Notebook` model

Add `Notebook::initial_page_base(&self) -> Option<PathBuf>` to `src/notebook.rs`. It derives the notebook folder name from `self.root.file_name()` and returns the matching top-level page base path using this preference order:

1. a top-level page whose base path exactly equals the folder name;
2. a top-level page whose base path equals the folder name slugified with `slugify_title`;
3. a top-level page whose own name slugifies to the same slug.

This keeps matching deterministic, UI-independent, and compatible with both manually named files such as `My Notebook.md` and pages created by Cartapacio under their slugged filename such as `my-notebook.md`. Directory-backed implicit pages are included because they are top-level pages in the scanned model.

Alternative considered: compare YAML `title` values by loading every note. Rejected because opening a notebook would need to read every page, malformed notes would complicate matching, and the user expectation is a namesake page in the page tree rather than a metadata search.

### 2. Open or create from the existing shell notebook flow

Add a UI-independent `src/initial_page.rs` planner that loads optional notebook configuration first. If a valid readable `initial_page` is configured, it returns that configured content path or implicit draft so it takes precedence over namesake matching. Invalid configuration or a missing/unreadable configured page returns an advisory notice and falls back to namesake planning. Namesake planning uses `Notebook::initial_page_base` and opens its content path, or calls `create_note(&root, Path::new(""), &folder_name, now)` when absent so slugified path safety, leading-H1 generation, managed timestamps, and collision checks are reused.

In `ShellUi::apply_notebook`, after installing state and resetting the shell, call `prepare_initial_page` and map its result. An existing `.md` page follows the normal Read-view default; a directory-backed implicit page follows the existing Edit-draft default without creating a file. When an implicit draft opens through this flow, focus the title field. For a created page, rescan the notebook through `reload_notebook_from_disk`, then open the relative page with `open_relative_note_with_mode(..., ViewMode::Edit)` and focus its title field, matching `New Page` behavior. Notices map to toasts, and failed creation leaves the normal selection/empty placeholder visible. The **New Notebook…** flow also creates the default `cartapacio.toml` template before activation as part of the notebook-configuration capability.

Alternative considered: keep an in-memory draft without creating the file. Rejected because the app's standard New Page flow writes the page immediately, the new page should appear in the sidebar and survive an untouched close, and using `create_note` preserves the creation-time H1 contract.

### 3. Document the behavior in the user guide

Update `docs/user-guide/notebooks.md` to explain namesake matching, the Read versus Edit outcomes for existing and missing pages, and the fallback placeholder on creation failure. Refresh its `updated` timestamp and validate links with the documentation test.

```mermaid
classDiagram
    direction LR
    class Notebook {
        +root: PathBuf
        +pages: Vec~Page~
        +has_pages() bool
        +initial_page_base() Option~PathBuf~
    }
    class InitialPagePlanner {
        +prepare_initial_page(notebook, name, now) InitialPagePlan
    }
    class ConfigLoader {
        +load_config(root) Result~NotebookConfig~
    }
    class ShellUi {
        +apply_notebook(notebook)
        +open_initial_page(notebookName)
        +open_note_inner(path, recordHistory, initialMode)
        +reload_notebook_from_disk() bool
    }
    class PageCreation {
        +create_note(root, parent, title, now) Result~PathBuf~
    }
    class OpenBehavior {
        Read view for existing content page
        Edit draft for implicit directory page
        Edit view with focused title for new page
    }
    ConfigLoader --> InitialPagePlanner : configured initial page
    Notebook --> InitialPagePlanner : namesake page lookup
    InitialPagePlanner --> ShellUi : target and notices
    ShellUi --> PageCreation : creates missing namesake page
    ShellUi --> OpenBehavior : delegates page opening
```

```mermaid
sequenceDiagram
    actor User
    participant Shell as ShellUi
    participant Planner as prepare_initial_page
    participant Config as ConfigLoader
    participant Notebook as Notebook
    participant Create as create_note
    participant Open as open_note_inner
    User->>Shell: activate notebook
    Shell->>Planner: plan initial page
    Planner->>Config: load optional configuration
    alt valid configured page exists
        Config-->>Planner: initial_page
        Planner-->>Shell: Open configured page
    else configured page unavailable or no config
        Config-->>Planner: default or notice
        Planner->>Notebook: initial_page_base()
        alt namesake page exists
            Notebook-->>Planner: Some(base)
            Planner-->>Shell: Open namesake page
        else no namesake page
            Notebook-->>Planner: None
            Planner->>Create: title = notebook folder name
            Create-->>Planner: relative content path
            Planner-->>Shell: Created page
            Shell->>Shell: reload notebook from disk
        end
    end
    Shell->>Open: open target path
    Shell->>Shell: focus title field for drafts and created pages
    Open-->>User: Read view or Edit view ready for editing
```

The core owns matching, the shell owns orchestration, and existing creation/opening components own their respective behavior. This keeps responsibilities separated (SOLID), avoids duplicating path slugging or note creation (DRY), and implements one simple flow (KISS).

## Risks / Trade-offs

- [Opening a notebook creates a new file when the namesake page is absent] → The created page uses the standard titled-page format and is the requested behavior; failures show a toast and do not block the notebook shell.
- [Folder names with spaces or punctuation may not match a raw filename] → Match both the exact folder name and its slugified form, and prefer exact matches first.
- [A malformed existing namesake page could be overwritten] → Existing matching content paths always go through `open_note_inner` and its error placeholder; creation only runs when no matching page exists.
- [Restoring last notebook on startup could create an unintended page in a folder that was deliberately emptied] → The same initial-page rule applies consistently to every active notebook; deleting the last page without reopening leaves the notebook empty until next open, when the namesake page is recreated by design.
- [Notebook configuration could conflict with namesake matching] → Load `cartapacio.toml` first, open a valid readable configured page, and show a toast before falling back to the namesake flow when the configured page or configuration is invalid.

## Migration Plan

No migration or manifest change is required. Existing notebooks keep all files unchanged; opening one without a namesake page creates a single ordinary Markdown page named after the notebook folder, and optional `cartapacio.toml` handling follows the notebook-configuration capability. Rolling back removes the initial-page flow and leaves any created Markdown page as a normal user page.
