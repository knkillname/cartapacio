# Proposal

## Why

Cartapacio already reads an optional `cartapacio.toml` to choose a notebook's `initial_page`, but each notebook should also be able to differ from app-wide preferences: enabling different Markdown capabilities or shell plugins, keeping journal entries in another folder, ignoring supporting folders, and starting new pages from a template. A per-notebook configuration file with its own settings dialog lets a notebook define these behaviors while keeping app-wide Preferences as the inherited default and preserving the namesake initial-page fallback when no configuration is present.

## What Changes

- Expand the optional root `cartapacio.toml` to support, alongside `initial_page`:
  - `ignored_folders`: relative folder paths whose page/subtree content is excluded from the whole app without deleting files.
  - `[journal] folder`: relative folder for journal notes while preserving `YYYY/MM/YYYY-MM-DD.md`.
  - `[page] template`: relative Markdown page whose body is appended under the automatic `# Title` heading of every newly created page.
  - `[capabilities]` and `[plugins]` boolean overrides keyed by registered identifiers.
- Apply notebook overrides over app-wide preferences for that notebook only; unspecified settings inherit app preferences, and resetting an override returns to inheritance.
- Add a modal `Notebook Settings…` dialog in the primary menu that shows effective state, writes explicit overrides and own settings immediately, preserves comments/format/unknown keys, and applies changes live to the open notebook.
- Validate configuration per key: malformed TOML or unreadable files warn and use defaults for all settings, while an invalid setting in valid TOML is ignored with a warning and the remaining settings still apply.
- Create a default `cartapacio.toml` for new notebooks with explicit own settings and commented examples for optional settings and inherited capability/plugin overrides.
- Update the user guide and affected OpenSpec capability specifications.

### Design overview

```mermaid
classDiagram
    direction LR
    class NotebookConfig {
        +initial_page Option~Path~
        +ignored_folders Vec~Path~
        +journal_folder Option~Path~
        +page_template Option~Path~
        +capability_overrides Map
        +plugin_overrides Map
    }
    class ConfigStore {
        +load_config(root) ConfigLoad
        +update_config(root, edit) Result
        +create_default_config(root) Result~bool~
    }
    class NotebookSettings {
        +resolve(preferences, config, descriptors) EffectiveSettings
        +ignored_folders() Vec~Path~
        +template_body(root) Result~Option~String~~
    }
    class NotebookScan {
        +scan_notebook_with_ignored(root, ignored) Notebook
    }
    class PageCreation {
        +create_note_with_template(options)
        +open_journal_note(root, date, settings)
    }
    class NotebookSettingsDialog {
        +show()
        +set_override(id, enabled)
        +reset_override(id)
    }
    class ShellUi {
        +apply_settings(settings)
        +rescan_notebook()
    }
    ConfigStore --> NotebookConfig : parses and edits
    NotebookSettings --> ConfigStore : reads diagnostics
    NotebookSettings --> NotebookScan : filters ignored folders
    NotebookSettings --> PageCreation : supplies journal folder and template
    NotebookSettingsDialog --> ConfigStore : format-preserving updates
    NotebookSettingsDialog --> ShellUi : applies effective settings live
```

```mermaid
sequenceDiagram
    actor User
    participant Dialog as NotebookSettingsDialog
    participant Config as ConfigStore
    participant Settings as NotebookSettings
    participant Shell as ShellUi
    User->>Dialog: change setting or override
    Dialog->>Config: format-preserving update
    alt write succeeds
        Config-->>Dialog: updated NotebookConfig
        Dialog->>Settings: resolve effective settings
        Settings-->>Dialog: settings and diagnostics
        Dialog->>Shell: apply settings live
        Shell-->>User: Read view, sidebar, and tasks update
    else write fails
        Config-->>Dialog: error
        Dialog-->>User: toast and previous state kept
    end
```

Configuration loading and format-preserving editing live in one focused core module (single responsibility); effective settings reuse existing preference resolution and ignore scanning feeds existing page consumers (DRY); and the explicitly selected paths and small per-key schema keep notebook configuration predictable (KISS).

## Capabilities

### New Capabilities

- `notebook-configuration`: optional `cartapacio.toml` settings, per-key validation and fallback, notebook overrides of capabilities/plugins and own settings, ignored folders, configurable journal folder and page template, format-preserving updates, and the `Notebook Settings…` dialog.

### Modified Capabilities

- `notebook-workspace`: page discovery excludes configured ignored folders and their page content/subtrees.
- `markdown-capabilities`: capability preferences stay app-wide by default but can be overridden per notebook, and notebook configuration may live inside the notebook folder.
- `shell-plugins`: plugin preferences stay app-wide by default but can be overridden per notebook, and activation resolves effective notebook state.
- `journal`: journal notes use the configured notebook journal folder, defaulting to `Journal`, while keeping the year/month/date layout.
- `task-tracking`: pending task aggregation excludes ignored folders and follows live ignored-folder changes.
- `notebook-interface`: the primary menu exposes `Notebook Settings…`, and notebook state remains outside the notebook while explicit configuration changes are allowed.

## Impact

- Adds a loose format-preserving TOML editing dependency alongside `toml = "1"`.
- Extends `src/notebook_config.rs` and adds UI-independent effective notebook settings resolution; updates notebook scanning, initial-page planning, shared note creation, journal paths, and shell state handling.
- Adds a `Notebook Settings` dialog and action wiring in `src/app/`, sharing generated preference-row controls with the existing Preferences dialog.
- Updates documentation under `docs/user-guide/notebooks.md`, `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/journal.md`, and related page-template/ignored-folder guidance.
- No changes to note file format, app preference file format, page ordering, or existing notebooks until a setting is explicitly changed or a notebook is newly created.
