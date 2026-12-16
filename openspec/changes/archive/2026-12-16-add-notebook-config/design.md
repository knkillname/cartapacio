# Design

## Context

See `proposal.md` for motivation. The baseline implementation already loads `cartapacio.toml` with `initial_page`, resolves the initial page through `src/initial_page.rs`, and creates a commented config for new notebooks. `scan_notebook` currently ignores only hidden entries, symlinks, non-Markdown files, and non-folders. Capabilities and shell plugins resolve from app-wide `RequestedPreferences` into `FeatureSet` and `ShellPluginSet`; the Preferences dialog generates rows from both static registries. Journal paths are fixed at `Journal/YYYY/MM/YYYY-MM-DD.md`, and every new page funnels through shared note creation that writes the automatic leading title heading.

The expanded configuration must remain UI-independent in its core, preserve comments and unknown keys when edited from the UI, degrade per invalid setting rather than losing unrelated settings, and keep app-wide preferences and state outside notebooks except for the user-controlled `cartapacio.toml`.

## Goals / Non-Goals

**Goals:**

- Extend `cartapacio.toml` with typed `initial_page`, `ignored_folders`, `[journal] folder`, `[page] template`, `[capabilities]`, and `[plugins]` settings, without a version field.
- Report malformed/unreadable files as all-default fallbacks, and valid-TOML per-key errors as warnings that ignore only the affected setting.
- Resolve effective capabilities/plugins by overlaying explicit notebook overrides on app-wide preferences, and resolve own notebook settings with documented defaults/conflicts.
- Filter ignored folders and their page content/subtrees out of scanning and every app surface while leaving files untouched.
- Apply a readable page template body after the automatic title heading in every new-page creation flow, and parameterize the journal folder.
- Provide an accessible modal `Notebook Settings…` dialog that writes format-preserving updates immediately and applies changes live.
- Keep current behavior when `cartapacio.toml` is absent and never create it merely by opening an existing notebook.

**Non-Goals:**

- No schema version field or automatic migration framework.
- No general-purpose template language or placeholders in page templates.
- No creation of template files or nonexistent journal folders from the settings picker.
- No modification of app preference file format, page ordering, note metadata rules, or runtime plugin/capability loading.
- No filesystem watcher for manual edits made while a notebook is already open; activation/reopen and dialog writes read the file.
- No per-notebook configuration of settings outside the listed keys.

## Decisions

### 1. Typed configuration with per-key diagnostics

Organize configuration under `src/notebook_config/` with `mod.rs` (public types and default config creation), `parse.rs` (loading and per-key validation), `paths.rs` (normalization and ignored-folder matching), and `edit.rs` (format-preserving updates), exposing:

- `NotebookConfig` exposing normalized `initial_page: Option<PathBuf>`, `ignored_folders: Vec<PathBuf>`, `journal_folder: Option<PathBuf>`, `page_template: Option<PathBuf>`, `capability_overrides: BTreeMap<String, bool>`, and `plugin_overrides: BTreeMap<String, bool>`.
- `ConfigDiagnostic` entries identifying an invalid key/section and reason, plus `NotebookConfigLoad { config, diagnostics }` and a fatal error path for unreadable files or malformed TOML.
- Relative-path normalization and validation reusing the existing rules for `initial_page` and adding folder validation for `ignored_folders` and `[journal] folder`, `.md` normalization for `[page] template`, and array-of-strings validation for `ignored_folders`. Paths inside an ignored folder are rejected for `initial_page`, `[page] template`, and `[journal] folder` as per-key invalid settings. Unknown top-level keys and unknown capability/plugin identifiers are ignored for forward compatibility.
- `parse_config`/`load_config` returning per-key diagnostics alongside valid settings; malformed TOML or read failures produce defaults with one configuration error. Existing `initial_page` behavior remains compatible.

Validation is per key so a typo in ignored folders never changes initial-page behavior or resets unrelated settings. A parser that rejects the whole file on first invalid value was rejected because it couples unrelated settings.

### 2. Format-preserving atomic updates and new-notebook defaults

Add a loose `toml_edit` dependency for format-preserving writes. `update_config(root, edit)` reads the existing file (or seeds the default template when the user explicitly changes a setting in an existing notebook without `cartapacio.toml`), applies only the requested key changes/removals through `DocumentMut`, and writes to a sibling temporary file followed by rename. On failure, the original file remains intact and a write diagnostic is returned. Edits preserve comments, whitespace, unknown keys, and unrelated settings.

`create_default_config` keeps create-new semantics and writes explicit own settings (`[journal] folder = "Journal"` and `ignored_folders = []`) with commented examples for `initial_page`, `[page] template`, `[capabilities]`, and `[plugins]`. Capability and plugin values are never pinned in the default template so new notebooks inherit app-wide preferences until overridden.

### 3. Effective settings overlay

Add a UI-independent settings resolver in `src/notebook_settings/` that takes app-wide `RequestedPreferences`, a `NotebookConfig`, and registry descriptors, and returns resolved notebook settings, with a shared `load_configured_template` helper also used by initial-page planning:

- Effective capability/plugin requested state clones app-wide `RequestedPreferences`, applies known notebook overrides, and ignores unknown identifiers. Existing `FeatureSet::from_requested` and `ShellPluginSet::from_requested` consume the resolved preferences unchanged, so capability/plugin activation keeps one resolution path.
- Own settings expose the normalized ignored folder list, effective journal folder (default `Journal`), and a page-template resolution that reads the template page body through the normal note loader so template front matter is not copied.
- A helper maps each known identifier to whether the notebook explicitly overrides it, enabling the dialog's inherited/overridden state and reset action without duplicating registry logic.

Changing global preferences recomputes effective settings for the active notebook; notebook overrides win, inherited settings follow global changes immediately.

```mermaid
classDiagram
    direction LR
    class RequestedPreferences {
        +is_requested(id) bool
        +set_requested(id, enabled) bool
    }
    class NotebookConfig {
        +capability_overrides Map
        +plugin_overrides Map
        +ignored_folders Vec~Path~
        +journal_folder Option~Path~
        +page_template Option~Path~
    }
    class NotebookSettings {
        +effective_preferences(preferences, config) EffectivePreferences
        +is_overridden(id) bool
        +journal_folder() Path
        +page_template(root) Result~Option~String~~
        +ignored_folders() &[Path]
    }
    class FeatureSet {
        +from_requested(preferences) FeatureSet
    }
    class ShellPluginSet {
        +from_requested(preferences) ShellPluginSet
    }
    class ConfigStore {
        +load_config(root) ConfigLoad
        +update_config(root, edit) Result
    }
    RequestedPreferences --> NotebookSettings : app-wide base
    ConfigStore --> NotebookConfig : parsed valid values
    NotebookConfig --> NotebookSettings : explicit overrides
    NotebookSettings --> FeatureSet : effective requested state
    NotebookSettings --> ShellPluginSet : effective requested state
```

### 4. Ignored folders in scanning and live rescan

Keep raw `scan_notebook(root)` for existing callers and add a filtered scan entry point accepting ignored folder paths (`scan_notebook_with_ignored` or a `ScanOptions` argument). During tree construction, skip any folder whose relative path is ignored, its sibling page content file (so a folder page is hidden with its folder), and its entire subtree. Files on disk are not touched. `NoteManagement`/link resolution continues to operate on the scanned page tree, so ignored pages naturally fail link lookup with the existing missing-target toast; sidebar, sidebar context menus, move dialogs, Properties navigation, and task aggregation consume the filtered tree and exclude them.

When the ignore list changes from the settings dialog, rescan the active notebook, refresh sidebar and tasks, and if the open page now falls under an ignored path, flush/close it and restore the normal placeholder state. `New Notebook…` folder validation uses the same filtered scan for "already contains pages" while never modifying existing config.

### 5. Configurable journal folder and shared page template body

Parameterize `journal_relative_path`/`open_journal_note` with the effective journal folder while preserving `YYYY/MM/YYYY-MM-DD.md` and creating missing folders. Keep `Journal` as default when configuration is absent or invalid.

Thread an optional template body through the shared note-creation path so `New Page`, `New Subpage`, automatic namesake initial-page creation, and journal creation all keep writing the automatic leading `# Title` heading, a blank line, and then the template body verbatim when a readable template page is configured. The template body is loaded from the template page's Markdown body (excluding its YAML front matter). Missing, unreadable, or ignored template files fall back to heading-only creation and return a warning notice so the shell shows a toast without blocking page creation. A separate rendering helper keeps heading/body separation in one place (DRY).

### 6. Initial-page planner and activation flow

Load and scan once during notebook activation/restore: load config diagnostics, scan with ignored folders, resolve effective settings, then plan the initial page. `prepare_initial_page` takes the resolved configuration/settings (or a planner input) to avoid loading the file twice, emits per-key/diagnostic notices, treats configured pages missing/unreadable/in ignored folders with the existing toast + namesake fallback, and passes the page template to namesake creation when needed. Unknown config keys and invalid non-initial settings never block opening the namesake page.

### 7. `Notebook Settings…` dialog and live application

Add a `Notebook Settings…` action to the primary menu, insensitive when no notebook is active, opening an accessible modal `adw::PreferencesDialog` from `src/app/notebook_settings/`, where `model.rs` owns generated row state and override mapping, `paths.rs` owns within-notebook candidate filtering, `controls.rs` owns dialog widgets and callbacks, and `mod.rs` owns shell presentation and live application:

- **Own settings:** journal-folder chooser, page-template chooser with clear action, and ignored-folder list with add/remove controls. Choices reuse the existing within-notebook folder/page list pattern from page management, filtered to valid non-conflicting candidates (existing folders for journal/ignored; readable Markdown pages for template; no root escape or ignored conflicts). Rows show current/effective values and accessible labels.
- **Capabilities and plugins:** generated rows from the static registries showing effective state and availability. Toggling writes an explicit boolean override immediately and shows a `Use Global Preference` reset action only while an override exists; resetting removes that key from `cartapacio.toml`. Inherited rows reflect app-wide state and cannot be mistaken for explicit notebook values.
- Extract shared row/subtitle/accessibility helpers from `src/app/preferences.rs` so both dialogs render registry rows identically (DRY) while global Preferences keeps its current behavior and persistence.

Each control change calls `update_config` immediately; on success the shell updates cached config/settings, recomputes `FeatureSet`/`ShellPluginSet`, applies plugin visibility (leaving Tasks view when disabled), re-renders an open Read view, and rescans for ignored-folder changes. On write failure it shows a toast and keeps the previous effective state/file. Changing initial page/template/journal folder affects the next initial-page activation or page/journal creation respectively.

```mermaid
sequenceDiagram
    actor User
    participant Shell as ShellUi
    participant Planner as prepare_initial_page
    participant Config as ConfigStore
    participant Scan as scan_notebook_with_ignored
    participant Settings as NotebookSettings
    participant Creation as PageCreation
    User->>Shell: open or restore notebook
    Shell->>Config: load_config(root)
    Config-->>Shell: NotebookConfig + diagnostics
    Shell->>Scan: scan with ignored_folders
    Scan-->>Shell: filtered Notebook
    Shell->>Settings: resolve preferences + config
    Settings-->>Shell: effective prefs, journal folder, template
    Shell->>Planner: plan initial page with settings and diagnostics
    alt configured initial page valid and readable
        Planner-->>Shell: Open configured page
    else absent or unavailable
        Planner->>Creation: namesake open/create with template
        Creation-->>Planner: created path or fallback notice
        Planner-->>Shell: target + notices
    end
    Shell-->>User: Read/Edit page and toasts
```

Configuration storage owns parsing/editing, the settings resolver owns effective state, scanning owns tree filtering, creation owns heading/template output, and the shell/dialog own widgets and live application (SRP/DRY/KISS).

## Risks / Trade-offs

- [Format-preserving edits could still reorder or drop comments] → Use `toml_edit` targeted key mutations, atomic replacement, and tests with comments, unknown keys, and unrelated tables; leave original untouched on failure.
- [Manual edits while the dialog is open conflict with cached UI state] → Re-read and re-parse the file on every dialog change, updating only the targeted key; no watcher is added in this scope.
- [Ignored folders hide linked/open content unexpectedly] → Exclude intentionally across sidebar/tasks/pickers/links, close an open page newly hidden by a live ignore change, show warnings for conflicting configured paths, and document behavior in the user guide.
- [Global Preferences changes appear ineffective when a notebook overrides a capability/plugin] → Show effective state and active overrides with `Use Global Preference` in the notebook dialog, and document inheritance/override precedence.
- [Template front matter or heading could be copied incorrectly] → Load only the template page body, always prepend the automatic title heading, separate it with a blank line, and test all new-page flows.
- [Per-key diagnostics could spam toasts or be swallowed] → Return structured diagnostics with stable messages, aggregate them during activation, and show a concise toast or summary while still applying valid settings.
- [Configuration module growth risks the 1000-line limit and strict lints] → Split into focused submodules if needed and keep functions small with documented invariants; run strict verification in every task group.
- [New notebooks with explicit own settings still need inheritance for global capabilities/plugins] → Write explicit `[journal] folder` and empty `ignored_folders` only; keep capability/plugin values commented and unpinned.

## Migration Plan

Existing notebooks remain unchanged: opening one without `cartapacio.toml` does not create it and keeps namesake/normal defaults. The first explicit change in `Notebook Settings…` creates or updates the file format-preservingly. New notebooks receive the updated default template. Files from the baseline `initial_page` feature remain valid; no version field or migration step is required. Rolling back leaves harmless non-Markdown `cartapacio.toml` files that page discovery ignores.
