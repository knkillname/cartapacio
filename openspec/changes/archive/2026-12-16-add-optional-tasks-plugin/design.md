# Design

## Context

Cartapacio already has a static Markdown capability registry in `src/capabilities/mod.rs`. That registry is intentionally scoped to declarative Read-view contributions: parser options, preview elements, and page extras. It explicitly disallows GTK dependencies and runtime loading. All four existing Markdown capabilities (`toc`, `math`, `mermaid`, `page-information`) currently declare `default_enabled: false`.

The pending-tasks explorer is different. Its core logic (`src/tasks.rs`) is UI-independent, but the explorer itself is an app-shell surface (`src/app/tasks_ui.rs`): a header-bar toggle, a content-stack page, list-row widgets, and shell state refreshes. Forcing it into the Markdown capability contract would violate the existing separation of concerns.

Preferences are already persisted app-wide by `src/preferences.rs` under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`. The Preferences dialog is generated from the capability registry in `src/app/preferences.rs`.

## Goals / Non-Goals

**Goals:**

- Add a compile-time static registry of optional shell plugins without runtime loading or a plugin ABI.
- Register `tasks-explorer` as a shell plugin that is enabled by default.
- Register all existing Markdown capabilities (`toc`, `math`, `mermaid`, `page-information`) enabled by default while keeping every one disableable in Preferences.
- Share preference persistence and generated Preferences UI between Markdown capabilities and shell plugins.
- Gate the Tasks toggle, shortcuts, and Tasks view on plugin activation, including immediate disable behavior.
- Keep `src/tasks.rs`, task-list parsing, and Read-view checkbox rendering independent of the plugin.

**Non-Goals:**

- Dynamic loading, external plugin files, scripting, or a stable ABI for third-party plugins.
- Removing or changing Markdown task-list syntax, extraction, or completion behavior.
- Changing how existing Markdown capabilities are registered or rendered beyond their default enabled state.
- Changing behavior for explicit user preferences: a capability or plugin saved as disabled stays disabled.

## Decisions

### Separate static shell plugin registry

Add `src/plugins.rs` in the core library with a `ShellPlugin` trait exposing a `ShellPluginDescriptor` (stable kebab-case id, label, description, default enabled state, availability) and a static `SHELL_PLUGINS` list. The single implementation is the `tasks-explorer` plugin with `default_enabled: true`.

Validation mirrors the capability registry: reject non-kebab-case or duplicate ids, empty metadata, and unavailable plugins without a reason. Shell plugin modules stay GTK-free; the app shell owns widgets and decides how to mount a plugin's surface from the resolved plugin set.

**Alternative considered:** Extend `Capability` with shell-surface hooks. Rejected because it mixes Read-view declarations with GTK shell lifecycle and weakens the single responsibility of the Markdown capability contract.

**Alternative considered:** Keep the Tasks toggle always mounted and merely hide it with CSS/visibility when disabled. Rejected as the primary design because gating activation in state and actions prevents keyboard shortcuts or stale callbacks from opening the Tasks view; buttons can still be created once and hidden for KISS, as long as all activation paths check plugin state.

### Enabled-by-default capabilities and plugin

Set `default_enabled: true` in the descriptors for `toc`, `math`, `mermaid`, `page-information`, and `tasks-explorer`. Descriptor tests and fresh-preference resolution must verify all five default to active. Explicit saved `false` values continue to win, so users can disable any capability or the tasks explorer in Preferences and keep that choice across restarts.

When no preferences file exists or a malformed file falls back to defaults, all five optional features resolve active. This changes the first-run Read view from the previous strict baseline to the full feature set; disabling all features still restores the strict CommonMark plus task lists baseline.

### Shared preference model and generated UI

`RequestedPreferences` tracks requested state for every known optional feature: Markdown capabilities and shell plugins. The existing versioned `preferences.conf` format and atomic write path are reused; known plugin ids are serialized alongside capability ids, unknown ids stay ignored, and missing or malformed files fall back to descriptor defaults.

The Preferences dialog adds a Plugins group generated from the shell plugin registry, using the same accessible `SwitchRow` pattern as Markdown capabilities. A plugin toggle persists, recomputes a `ShellPluginSet` (resolved from requested state and availability), and applies immediately by refreshing shell visibility and active views. The existing capability `FeatureSet` continues to resolve only Markdown capabilities.

### Shell integration for `tasks-explorer`

`ShellState` keeps the resolved `ShellPluginSet`. The Tasks toggle is visible and sensitive only when the notebook is open and `tasks-explorer` is active. Any action or shortcut that opens the Tasks view checks the same activation query. When the plugin is disabled while the Tasks view is showing, the shell hides the Tasks view first (restoring the note or placeholder and clearing transient Tasks state), then hides the toggle. Enabling the plugin immediately exposes the toggle without restarting.

`src/tasks.rs` remains always compiled and tested. Markdown task-list parsing and preview rendering stay in the strict baseline, so disabling the explorer leaves `- [ ]` checkboxes rendering in Read view and raw syntax in Edit view.

### SOLID, DRY, and KISS structure

```mermaid
classDiagram
    class ShellPlugin {
        <<trait>>
        +descriptor() ShellPluginDescriptor
    }
    class ShellPluginDescriptor {
        +id: String
        +label: String
        +description: String
        +default_enabled: bool
        +availability: Availability
    }
    class TasksExplorerPlugin {
        +descriptor() ShellPluginDescriptor
    }
    class ShellPlugins {
        <<static registry>>
        +descriptors() Vec~ShellPluginDescriptor~
        +validate() Result
    }
    class RequestedPreferences {
        +is_requested(id) bool
        +set_requested(id, enabled) bool
    }
    class ShellPluginSet {
        +resolve(descriptors, requested) ShellPluginSet
        +is_active(id) bool
    }
    class PreferencesDialog {
        +render_capability_rows()
        +render_plugin_rows()
    }
    class ShellState {
        +plugins: ShellPluginSet
        +showing_tasks: bool
    }

    ShellPlugin <|.. TasksExplorerPlugin
    ShellPlugins o-- ShellPlugin
    ShellPlugins o-- ShellPluginDescriptor
    TasksExplorerPlugin --> ShellPluginDescriptor
    RequestedPreferences --> ShellPlugins : persists known ids
    ShellPluginSet --> ShellPluginDescriptor : resolves active state
    ShellPluginSet --> RequestedPreferences
    PreferencesDialog --> ShellPlugins : generates rows
    PreferencesDialog --> RequestedPreferences : writes toggles
    ShellState --> ShellPluginSet : gates tasks view
```

```mermaid
sequenceDiagram
    actor User
    participant Prefs as PreferencesDialog
    participant Store as RequestedPreferences
    participant Shell as ShellState
    participant Tasks as TasksView

    User->>Prefs: Disable tasks-explorer
    Prefs->>Store: set_requested("tasks-explorer", false) and save
    Prefs->>Shell: apply_plugin_preferences()
    Shell->>Shell: resolve ShellPluginSet
    alt Tasks view is active
        Shell->>Tasks: hide_tasks_view() restore note or placeholder
    end
    Shell->>Shell: hide Tasks toggle and block Tasks shortcuts
    Note over Shell,Tasks: src/tasks.rs and Markdown task preview unchanged
```

The registry enforces one descriptor per plugin (single responsibility). Preference persistence and the Preferences dialog depend on descriptors rather than concrete plugin widgets (dependency inversion and DRY). The shell resolves activation through a small set query (KISS), and the existing tasks implementation is not rewritten to fit the plugin model.

## Risks / Trade-offs

- [Hidden cached task rows or stale callbacks could complete tasks after the plugin is disabled] -> Gate every Tasks activation and completion path on the resolved `ShellPluginSet`, clear `showing_tasks` and transient tasks state when disabled, and keep notes unchanged when leaving the view.
- [Existing users may be surprised that math, Mermaid, page information, TOC, and Tasks now appear by default] -> Keep every feature disableable in Preferences, persist explicit opt-outs, and document the new defaults in README. Users without a preferences file see all features enabled until they opt out.
- [Preferences file compatibility with existing capability-only files] -> Keep version 1 and the same `key=value` parser; absent plugin keys resolve to descriptor defaults (`tasks-explorer` enabled), explicit saved capability values are preserved, and unknown keys remain ignored.
- [The Preferences dialog conflates Markdown capabilities with shell plugins] -> Render a separate Plugins group with clear labels and descriptions while sharing row construction and persistence code.
- [Wording "plugin" could imply runtime loading] -> Document explicitly in README and rustdoc that plugins are compile-time modules with no dynamic loading or plugin ABI.

## Migration Plan

1. Add the UI-independent shell plugin registry and validation tests, with `tasks-explorer` enabled by default.
2. Change `default_enabled` to `true` for `toc`, `math`, `mermaid`, and `page-information` and update descriptor/default-preference tests.
3. Extend preference state and persistence to include shell plugin identifiers while preserving defaults and malformed-file fallback.
4. Add the generated Plugins preference group and immediate application path.
5. Gate Tasks entry points and active-view state on `tasks-explorer` activation.
6. Update specs and README. Existing preferences files with explicit `false` values continue to keep those features disabled; missing plugin keys resolve to `tasks-explorer` enabled by default.
7. Rollback is removing the registry/UI integration and restoring the unconditional Tasks toggle and previous descriptor defaults; task data and note files are never rewritten by the plugin toggle.

## Open Questions

None.
