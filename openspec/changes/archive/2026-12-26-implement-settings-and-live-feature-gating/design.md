# Design

## Context

Core config parser/edit spans, feature registry, preferences codec, host config:update/preferences:* IPC handlers, and snapshot feature/plugin resolution already exist. OS-37 supplies dialogs/store wiring and live renderer cleanup.

## Decisions

- `useSettingsStore` owns `preferences`, dialog open flags, `saving`/`error`. `initialize()` loads preferences and applies stored `colorTheme` via app store; `savePreferences` invokes `preferences:save`, updates DTO, applies theme immediately, refreshes notebook snapshot via `notebook:refresh` so global plugin activation changes flow to feature sets, and on failure toasts/reloads previous preferences. `setColorTheme`/`setGlobalPlugin` are thin wrappers. `updateConfig` invokes `config:update` with typed `ConfigEdit`, applies returned snapshot live (feature/plugin sets, journal folder/page template/ignored folders/overrides), and toasts leaving previous snapshot on failure.
- `PreferencesDialog` lists COLOR_THEMES sorted by localized labels via `themesSortedByLabel` in a full-width native select; only global shell plugin descriptors render as SwitchRows with stored requested/default state, descriptions, and unavailable reasons; notebook-scoped plugins/capabilities never appear. Selection persists immediately and failures reset the select to app color theme.
- `NotebookSettingsDialog` renders notebook store/config values: journal folder and page template text inputs + chooser buttons expanding in-notebook folder/page candidate lists, Clear/clear-template edits, ignored folder list remove buttons + input/candidates + Add Ignored Folder; capability rows from CAPABILITIES and notebook plugin rows from SHELL_PLUGINS(scope==='notebook') show effective state, inherited/global-default hint, availability reason, and explicit override toggle edits; overridden rows expose `Use Global Default` to remove override; keys include revision so failed toggles re-sync checkbox DOM. Action-row buttons use compact centered CSS. Esc/Close dismiss via ModalDialog.
- Notebook `applySnapshot` clears active page/editor fields when active base disappears from refreshed pages (e.g. ignored folder now containing open page) and leaves Resources mode to content placeholder; existing watchers in tasks/journal/search/resources react to snapshot feature/plugin/generation changes (Journal calendar closes on plugin disable, Tasks store leaves view, Read/math/mermaid/toc gating recompute live). Registry Tasks Explorer description aligned to existing catalog message so UI localization calls stay valid.

## Diagram

```mermaid
classDiagram
    class SettingsStore {
      +preferences
      +initialize()
      +savePreferences()
      +setColorTheme()
      +setGlobalPlugin()
      +updateConfig()
    }
    class PreferencesDialog
    class NotebookSettingsDialog
    class App
    class NotebookStore
    PreferencesDialog --> SettingsStore
    NotebookSettingsDialog --> SettingsStore
    NotebookSettingsDialog --> NotebookStore
    App --> PreferencesDialog
    App --> NotebookSettingsDialog
    SettingsStore --> NotebookStore : snapshot refresh/apply
```

One settings store centralizes persistence/rollback while dialogs remain generated from core registries and notebook snapshot state (SRP/DRY/KISS).

## Risks

- Failed saves must not leave optimistic UI or active features changed: store updates local state only from successful host responses; dialog keys force switch re-render after failure; tests assert prior state and checkbox restoration.
- Ignored folder change removing the open page must not leave stale Edit/Resources state: snapshot cleanup clears active page/editor and Resources view; tests cover added/removed Current folder closing the open page.
