# Design

## Context

`ShellUi::apply_notebook` installs a scanned notebook, then calls `open_initial_page`, which currently resolves a namesake page via `Notebook::initial_page_base` or creates one in Edit mode. Notebook roots may contain non-Markdown files, which `scan_notebook` already ignores. There is no notebook-local configuration today. The change adds an optional root `cartapacio.toml` parsed by a UI-independent module and integrates it into the initial-page flow while preserving current behavior as the default.

## Goals / Non-Goals

**Goals:**

- Support an optional `cartapacio.toml` at the notebook root with `initial_page = "relative/path.md"` (extension optional).
- Open the configured page on notebook activation when it exists in the scanned notebook and is readable.
- Warn and fall back to the existing namesake initial-page behavior for invalid configuration or a missing/unreadable configured page.
- Create a default annotated `cartapacio.toml` when creating a new notebook, without overwriting an existing file or creating one for existing notebooks.
- Keep parsing, validation, and file creation in core code with tests and no GTK dependency.

**Non-Goals:**

- No per-notebook preferences, plugin toggles, theme settings, or ignored-file rules in this first version.
- No automatic creation of the configured page when `initial_page` is missing.
- No migration or modification of existing notebook folders.
- No changes to page loading, note format, sidebar ordering, or link resolution.

## Decisions

### 1. Add a focused `notebook_config` module

Create `src/notebook_config.rs` exporting:

- `CONFIG_FILE_NAME: &str = "cartapacio.toml"`;
- `NotebookConfig` with `initial_page(&self) -> Option<&Path>`, where the path is normalized to a notebook-relative `.md` content path;
- `config_path(root: &Path) -> PathBuf`;
- `load_config(root: &Path) -> Result<NotebookConfig, NotebookConfigError>`, which returns the default config when the file is absent, reads and parses it otherwise;
- `parse_config(contents: &str) -> Result<NotebookConfig, NotebookConfigError>`;
- `create_default_config(root: &Path) -> Result<bool, NotebookConfigError>`, which creates a default commented template only if the file does not exist and returns whether it wrote a file.

Use the `toml` crate's table parser to read `initial_page` as a string. Unknown keys are ignored for forward compatibility. Validate that `initial_page` is non-empty, relative, contains only normal components (no `..`, root, or prefix), and targets a `.md` file after appending `.md` when no extension is present. The default template is comments only with a commented `initial_page = "home.md"` example, so a new notebook still uses the namesake fallback until the user edits it.

Alternative considered: derive a serde struct with `serde::Deserialize`. Rejected to avoid enabling serde derive just for one optional string field and to keep explicit validation and error messages simple.

### 2. Integrate configuration into the existing initial-page flow

Add the configuration lookup to the UI-independent initial-page planner in `src/initial_page.rs`, which `ShellUi::open_initial_page` calls before mapping the plan to widgets:

1. Load `notebook_config::load_config(&notebook.root)` before namesake lookup.
2. If loading succeeds and `initial_page` is set, resolve its base with `page_base_from_content` and verify `notebook.find_page(base)` exists. For a content page, verify `load_note` succeeds before returning it; for an implicit directory page, return an Edit draft target. The shell opens it through `open_note_inner`, focusing the title field for implicit drafts.
3. If the configured page is missing or unreadable, return `ConfiguredPageUnavailable` so the shell shows `Initial page not found; using defaults` and continues with the existing namesake behavior.
4. If parsing/reading the configuration fails, return `InvalidConfiguration` so the shell shows `Invalid notebook configuration; using defaults` and continues with the existing namesake behavior without modifying the file.
5. If no configuration or no `initial_page` is present, return the existing namesake lookup/create target unchanged.

This keeps one initial-page path and avoids duplicating page-open logic. A missing configured page is never created, matching the requested warning-and-default behavior.

### 3. Create a default configuration only for new notebooks

In `ShellUi::open_selected_folder`, when `FolderPurpose::New` validates an empty/no-pages folder, call `create_default_config(&notebook.root)` before applying the notebook. If creation fails, show `Couldn't create notebook configuration` and continue opening the notebook so the shell remains usable. Existing notebooks (and folders opened with **Open Notebook…**) are never modified by configuration loading.

`create_default_config` uses `OpenOptions::create_new(true)` so an existing `cartapacio.toml` is preserved; if a partial write fails, the newly created file is removed. `scan_notebook` already ignores non-Markdown files, so the config file never appears as a page; add a regression assertion in tests.

```mermaid
classDiagram
    direction LR
    class NotebookConfig {
        +initial_page() Option~Path~
    }
    class ConfigParser {
        +load_config(root) Result~NotebookConfig~
        +parse_config(contents) Result~NotebookConfig~
        +create_default_config(root) Result~bool~
    }
    class ConfigError {
        <<enumeration>>
        Read
        Write
        Parse
        InvalidInitialPage
    }
    class ShellInitialPage {
        +open_initial_page(name)
        +open_configured_page(page)
        +open_default_page(name)
    }
    class ExistingPageOpener {
        +open_note_inner(path, recordHistory, initialMode)
    }
    ConfigParser --> NotebookConfig : returns parsed configuration
    ConfigParser --> ConfigError : reports invalid input
    ShellInitialPage --> ConfigParser : loads config first
    ShellInitialPage --> ExistingPageOpener : reuses page opening
    ShellInitialPage --> ShellInitialPage : falls back to namesake flow
```

```mermaid
sequenceDiagram
    actor User
    participant Shell as ShellInitialPage
    participant Config as ConfigParser
    participant Notebook as Notebook
    participant Opener as ExistingPageOpener
    User->>Shell: open/restore notebook
    Shell->>Config: load_config(root)
    alt configured page is valid and readable
        Config-->>Shell: initial_page
        Shell->>Notebook: find_page(base)
        Shell->>Opener: open_note_inner(path)
        Opener-->>User: configured page shown
    else config invalid or page unavailable
        Config-->>Shell: error or missing page
        Shell->>Shell: show toast
        Shell->>Shell: open_default_page(namesake)
        Shell->>Opener: open/create namesake page
        Opener-->>User: default initial page shown
    end
```

The configuration module owns file parsing and validation; the shell owns activation ordering and fallback; existing page lookup/opening remains the single path for displaying pages (SRP/DRY). The single optional key and fallback keep the feature small and predictable (KISS).

## Risks / Trade-offs

- [Malformed TOML blocks notebook startup] → Always catch config errors in the shell, show a toast, and continue with default namesake behavior without editing the file.
- [Configured path escapes the notebook or targets a symlink/hidden file] → Reject absolute/parent paths during parsing, resolve only pages present in the scanned `Notebook`, and verify content readability before opening.
- [Creating config on new notebooks changes an existing test expectation that no extra files are created] → Update the requirement and scenarios explicitly; only `cartapacio.toml` is added, no other config or manifest files.
- [Writing the default file could overwrite a user file] → Use create-new semantics and preserve any existing `cartapacio.toml`; remove a partially written new file on failure.
- [A missing configured page creates an unrelated namesake page through fallback] → This is the confirmed default behavior; show a clear toast first and document the fallback.

## Migration Plan

No migration is required. Existing notebooks without `cartapacio.toml` keep using namesake matching and are not modified on open. New notebooks receive the commented template. Removing or editing `initial_page` immediately returns to or changes the configured behavior on the next notebook activation. Rolling back the code leaves harmless `cartapacio.toml` files that are ignored as non-Markdown entries.
