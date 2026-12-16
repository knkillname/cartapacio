# Spec Delta

## MODIFIED Requirements

### Requirement: Generated capability preferences
The Preferences dialog MUST be generated from the capability registry, present an accessible switch row with the capability label and description for every registered capability, reflect the current app-wide enabled state, and apply changes immediately to the open Read view, its capability-provided side panel, and the next opened Properties dialog without restarting or modifying note files. A notebook override takes precedence over the app-wide preference in that notebook.

#### Scenario: Toggle appears automatically
- **WHEN** a capability is present in the registry
- **THEN** the Preferences dialog shows a switch row for it labeled with the descriptor label and description

#### Scenario: Toggle updates Read view immediately
- **WHEN** the user switches a non-overridden capability on or off while a page is open in Read view
- **THEN** the Read view re-renders with the new capability state and its side panel appears, disappears, or updates without restarting the application or changing the note file, and Properties reflects the new state

#### Scenario: Notebook override keeps precedence over app preference
- **WHEN** the active notebook overrides a capability and the user changes that capability in Preferences
- **THEN** the open notebook keeps its notebook override state and the app-wide preference changes only for inherited notebooks

#### Scenario: Toggle is keyboard accessible
- **WHEN** the user navigates the Preferences dialog with Tab, arrow keys, Space, and Esc
- **THEN** every capability switch is reachable, has a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Persisted capability preferences
App-wide capability states MUST persist under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`, using versioned `key=value` content written atomically. Missing or invalid files MUST fall back to descriptor defaults and unknown identifiers MUST be ignored. App preferences MUST never be written inside notebooks; optional root `cartapacio.toml` overrides are allowed as described by notebook-configuration.

#### Scenario: Preference changes survive restart
- **WHEN** the user enables a capability and later starts the application again
- **THEN** the capability remains enabled as loaded from the preferences file

#### Scenario: Unknown or removed capability is ignored
- **WHEN** the preferences file contains an identifier not present in the registry
- **THEN** the application ignores that entry and keeps defaults for known capabilities

#### Scenario: Malformed preferences fall back safely
- **WHEN** the preferences file is missing, unreadable, has an unsupported version, or contains malformed values
- **THEN** the application uses descriptor defaults and does not fail to start

#### Scenario: Preferences stay outside notebooks
- **WHEN** the user toggles capabilities in Preferences while a notebook is open
- **THEN** the app preferences file is updated outside the notebook and no file inside the notebook folder is created or modified
