# shell-plugins Specification

## Purpose

Defines the compile-time registry of optional shell plugins, their generated Preferences controls, persisted enablement state, and activation behavior.

## Requirements

### Requirement: Built-in journal plugin
The compiled shell plugin registry MUST include an available `journal` plugin labeled `Journal`, enabled by default, whose enablement controls the journal menu actions, the `Ctrl+J` shortcut, and the sidebar journal calendar view.

#### Scenario: Journal plugin is registered and enabled by default
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `journal` descriptor is available, labeled `Journal`, and the plugin is active by default

#### Scenario: Disabling the journal plugin removes its entry points
- **WHEN** the user disables the Journal plugin in Preferences while a notebook is open
- **THEN** `Today's Journal`, `Journal for Date…`, `Ctrl+J`, and the sidebar journal view toggle are removed, the sidebar shows the page tree if the calendar was displayed, and journal note files remain unchanged

#### Scenario: Enabling the journal plugin restores its entry points immediately
- **WHEN** the user enables the Journal plugin in Preferences
- **THEN** its menu items, shortcut, and sidebar journal view toggle become available without restarting the application

#### Scenario: Notebook override disables the journal plugin
- **WHEN** the active notebook sets `[plugins] journal = false` while the app-wide preference is enabled
- **THEN** the journal entry points and sidebar calendar view are hidden for that notebook, the sidebar shows the page tree, and note files remain unchanged

### Requirement: Compile-time shell plugin registry
The core library MUST provide a static compile-time registry of optional shell plugins whose descriptors expose a stable kebab-case identifier, label, description, default enabled state, and availability. Core plugin modules MUST NOT depend on GTK, and contributors MUST register plugins by adding a module and one static entry without runtime loading.

#### Scenario: Plugin is registered
- **WHEN** a plugin module is added to the static shell plugin registry
- **THEN** its descriptor is available to preference generation, validation, and shell activation queries

#### Scenario: Invalid descriptors are rejected
- **WHEN** the registry contains duplicate identifiers, non-kebab-case identifiers, empty metadata, or an unavailable plugin without a reason
- **THEN** registry validation tests fail

#### Scenario: Unknown identifiers are ignored
- **WHEN** the preferences file names a plugin identifier not compiled into the registry
- **THEN** the application ignores that entry and applies defaults for known plugins

### Requirement: Generated shell plugin preferences
The Preferences dialog MUST present an accessible switch row for every registered shell plugin with its label, description, current app-wide state, and availability reason when unavailable. Toggling MUST persist immediately and apply to the running application without restart, except where the active notebook overrides that plugin; unavailable plugins MUST remain insensitive while retaining requested state.

#### Scenario: Toggle appears automatically
- **WHEN** a shell plugin is present in the static registry
- **THEN** the Preferences dialog shows a switch row for it with its label and description

#### Scenario: Toggle applies immediately
- **WHEN** the user switches a non-overridden shell plugin on or off
- **THEN** the running shell mounts or hides its entry points without restarting the application

#### Scenario: Notebook override keeps precedence over app preference
- **WHEN** the active notebook overrides a shell plugin and the user changes that plugin in Preferences
- **THEN** the open notebook keeps its notebook override state and the app-wide preference changes only for inherited notebooks

#### Scenario: Unavailable plugin shows reason
- **WHEN** a registered shell plugin reports itself unavailable
- **THEN** its preference row is insensitive, displays the reason, and does not activate the plugin

#### Scenario: Preferences are keyboard accessible
- **WHEN** the user navigates the Preferences dialog with Tab, arrow keys, Space, and Esc
- **THEN** every plugin switch is reachable with a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Persisted shell plugin preferences
Shell plugin app-wide enablement MUST persist under the existing Cartapacio preferences file outside notebooks using versioned `key=value` content written atomically. Missing, unreadable, malformed, or unsupported-version files MUST fall back to descriptor defaults, and toggling plugins in Preferences MUST NOT modify notebook files. Optional per-notebook overrides in root `cartapacio.toml` are allowed as described by the notebook-configuration capability.

#### Scenario: Preference survives restart
- **WHEN** the user enables a shell plugin and later starts the application again
- **THEN** the plugin remains enabled as loaded from the preferences file

#### Scenario: Malformed preferences fall back safely
- **WHEN** the preferences file is missing, unreadable, malformed, or has an unsupported version
- **THEN** the application uses descriptor defaults and does not fail to start

#### Scenario: Preferences stay outside notebooks
- **WHEN** the user toggles shell plugins in Preferences while a notebook is open
- **THEN** the app preferences file is updated outside the notebook and no file inside the notebook folder is created or modified

### Requirement: Static shell plugin activation
The shell MUST query plugin activation through a UI-independent feature set resolved from app-wide requested preferences overlaid with the active notebook's overrides and descriptor availability. Disabling a plugin MUST remove its entry points and active surface without changing note bytes or baseline Markdown rendering.

#### Scenario: Disabled plugin has no entry point
- **WHEN** a shell plugin is disabled
- **THEN** its header controls, shortcuts, and views are not exposed by the shell

#### Scenario: Disabling an active plugin leaves its view
- **WHEN** the user disables a shell plugin while its view is displayed
- **THEN** the shell leaves that view, restores the note or placeholder content, and leaves note files unchanged

#### Scenario: Notebook override disables a plugin
- **WHEN** the active notebook sets a plugin override to false while the app-wide preference is enabled
- **THEN** the plugin's entry points and views are hidden for that notebook, its active view is left if displayed, and note files remain unchanged
