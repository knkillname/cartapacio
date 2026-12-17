# Spec Delta

## MODIFIED Requirements

### Requirement: Built-in journal plugin
The compiled shell plugin registry MUST include an available `journal` plugin labeled `Journal`, enabled by default, whose enablement controls the journal menu actions, the `Ctrl+J` shortcut, and the sidebar journal calendar view.

#### Scenario: Journal plugin is registered and enabled by default
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `journal` descriptor is available, labeled `Journal`, and the plugin is active by default

#### Scenario: Disabling the journal plugin removes its entry points
- **WHEN** the user disables the Journal plugin in Preferences while a notebook is open
- **THEN** `Today’s Journal`, `Journal for Date…`, `Ctrl+J`, and the sidebar journal view toggle are removed, the sidebar shows the page tree if the calendar was displayed, and journal note files remain unchanged

#### Scenario: Enabling the journal plugin restores its entry points immediately
- **WHEN** the user enables the Journal plugin in Preferences
- **THEN** its menu items, shortcut, and sidebar journal view toggle become available without restarting the application

#### Scenario: Notebook override disables the journal plugin
- **WHEN** the active notebook sets `[plugins] journal = false` while the app-wide preference is enabled
- **THEN** the journal entry points and sidebar calendar view are hidden for that notebook, the sidebar shows the page tree, and note files remain unchanged
