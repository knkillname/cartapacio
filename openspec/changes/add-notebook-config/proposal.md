# Proposal

## Why

Cartapacio currently chooses a notebook's initial page only from the notebook folder name. A notebook should be configurable from its own root so users can select a specific starting page (for example `home.md` or `Projects/Inicio.md`) without renaming files or changing the folder. A `cartapacio.toml` file gives each notebook a clear, human-readable place for that configuration while keeping the existing automatic initial-page behavior as the fallback when no configuration is present.

## What Changes

- Add an optional `cartapacio.toml` file at the root of a notebook. It is plain TOML, ignored by page discovery, and supports an `initial_page` string containing a relative path inside the notebook to a Markdown page, with or without the `.md` extension.
- When a notebook becomes active, load `cartapacio.toml` and open the configured initial page if it exists and is readable. If the file is absent, use the existing namesake initial-page behavior; if the configuration is malformed or the configured page is missing/unreadable, show a brief toast and fall back to the existing namesake behavior.
- When the user creates a new notebook through **New Notebook…**, create a default `cartapacio.toml` in its root containing commented guidance and an example `initial_page` entry. Existing configuration files are never overwritten; opening an existing notebook without a config file does not create one.
- Validate `initial_page` as a relative `.md` page path that cannot escape the notebook root, rejecting absolute paths, parent-directory traversal, non-string values, and non-Markdown extensions.
- Reuse the existing notebook scan, page lookup, page opening, and creation paths; the configuration parser stays UI-independent and unit tested.
- Update the user guide and affected OpenSpec capability specifications.

### Design overview

```mermaid
classDiagram
    direction LR
    class NotebookConfig {
        +initial_page() Option~Path~
    }
    class ConfigLoader {
        +load_config(root) Result~NotebookConfig~
        +parse_config(contents) Result~NotebookConfig~
        +create_default_config(root) Result~bool~
    }
    class InitialPageFlow {
        +openInitialPage(notebook)
        +openConfiguredPage(page)
        +openDefaultPage(notebookName)
    }
    class Notebook {
        +root: PathBuf
        +pages: Vec~Page~
        +find_page(base) Option~Page~
        +initial_page_base() Option~PathBuf~
    }
    class PageOpener {
        +open_note_inner(path, recordHistory, initialMode)
    }
    class UserGuide {
        +docs/user-guide/notebooks.md
    }
    ConfigLoader --> NotebookConfig : parses TOML
    InitialPageFlow --> ConfigLoader : loads notebook config
    InitialPageFlow --> Notebook : locates configured page
    InitialPageFlow --> PageOpener : opens configured or fallback page
    InitialPageFlow --> UserGuide : documented behavior
    ConfigLoader --> Notebook : creates default file for new notebooks
```

```mermaid
sequenceDiagram
    actor User
    participant Shell as ShellUi
    participant Config as ConfigLoader
    participant Notebook as Notebook
    participant Opener as open_note_inner
    User->>Shell: activate notebook
    Shell->>Config: load_config(root)
    alt valid initial_page exists and is readable
        Config-->>Shell: initial_page path
        Shell->>Notebook: find_page(base)
        Shell->>Opener: open configured page
        Opener-->>User: configured Read page or Edit draft
    else absent, invalid, missing, or unreadable config page
        Config-->>Shell: default or error
        Shell->>Shell: toast on invalid/missing configured page
        Shell->>Shell: open namesake fallback (existing behavior)
    end
```

Parsing, validation, and default-file creation live in a focused `notebook_config` module (single responsibility); the shell reuses existing page lookup/opening and namesake fallback paths instead of duplicating them (DRY); and the file format stays a small optional TOML key rather than a full configuration system (KISS).

## Capabilities

### New Capabilities

- `notebook-configuration`: optional `cartapacio.toml` root configuration, `initial_page` parsing/validation, configured initial-page selection with fallback, and default file creation for new notebooks.

### Modified Capabilities

- `notebook-workspace`: new notebooks now create a default `cartapacio.toml` configuration file in addition to the initial page, while opening an existing notebook without one leaves the folder unchanged.

## Impact

- Adds the `toml = "1"` dependency and new `src/notebook_config.rs` module with unit tests and rustdoc.
- Updates `src/lib.rs` and `src/app/pages.rs`.
- Updates `docs/user-guide/notebooks.md` and the modified capability delta specifications.
- No changes to note format, page contents, preferences, release installation, or existing notebooks without `cartapacio.toml`.
