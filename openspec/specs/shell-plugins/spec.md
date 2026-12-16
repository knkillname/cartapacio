# shell-plugins Specification

## Purpose

Defines the compile-time registry of optional shell plugins, their generated Preferences controls, persisted enablement state, and activation behavior.

## Requirements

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
The Preferences dialog MUST present an accessible switch row for every registered shell plugin with its label, description, current state, and availability reason when unavailable. Toggling MUST persist immediately and apply to the running application without restart, and unavailable plugins MUST remain insensitive while retaining their requested state.

#### Scenario: Toggle appears automatically
- **WHEN** a shell plugin is present in the static registry
- **THEN** the Preferences dialog shows a switch row for it with its label and description

#### Scenario: Toggle applies immediately
- **WHEN** the user switches a shell plugin on or off
- **THEN** the running shell mounts or hides its entry points without restarting the application

#### Scenario: Unavailable plugin shows reason
- **WHEN** a registered shell plugin reports itself unavailable
- **THEN** its preference row is insensitive, displays the reason, and does not activate the plugin

#### Scenario: Preferences are keyboard accessible
- **WHEN** the user navigates the Preferences dialog with Tab, arrow keys, Space, and Esc
- **THEN** every plugin switch is reachable with a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Persisted shell plugin preferences
Shell plugin enablement MUST persist app-wide under the existing Cartapacio preferences file outside notebooks using versioned `key=value` content written atomically. Missing, unreadable, malformed, or unsupported-version files MUST fall back to descriptor defaults, and toggling plugins MUST NOT modify notebook files.

#### Scenario: Preference survives restart
- **WHEN** the user enables a shell plugin and later starts the application again
- **THEN** the plugin remains enabled as loaded from the preferences file

#### Scenario: Malformed preferences fall back safely
- **WHEN** the preferences file is missing, unreadable, malformed, or has an unsupported version
- **THEN** the application uses descriptor defaults and does not fail to start

#### Scenario: Preferences stay outside notebooks
- **WHEN** the user toggles shell plugins while a notebook is open
- **THEN** no preferences file or plugin configuration is created or modified inside the notebook folder

### Requirement: Static shell plugin activation
The shell MUST query plugin activation through a UI-independent feature set resolved from requested preferences and descriptor availability. Disabling a plugin MUST remove its entry points and active surface without changing note bytes or baseline Markdown rendering.

#### Scenario: Disabled plugin has no entry point
- **WHEN** a shell plugin is disabled
- **THEN** its header controls, shortcuts, and views are not exposed by the shell

#### Scenario: Disabling an active plugin leaves its view
- **WHEN** the user disables a shell plugin while its view is displayed
- **THEN** the shell leaves that view, restores the note or placeholder content, and leaves note files unchanged
