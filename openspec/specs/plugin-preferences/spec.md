# plugin-preferences Specification

## Purpose

Let each vault choose which built-in plugins are active, without leaving the
application, and explain plugin problems in readable language.

## Requirements

### Requirement: Per-vault plugin enablement

The vault settings SHALL accept a `plugins.disabled` list of plugin identifiers
and a `plugins.enabled` list of local plugin identifiers. Every built-in plugin
SHALL be enabled unless its identifier appears in `plugins.disabled`. Every local
plugin SHALL remain disabled unless its identifier appears in `plugins.enabled`
and not in `plugins.disabled`. An absent `plugins` section SHALL mean every
built-in plugin is enabled and every local plugin is disabled.

#### Scenario: Enabling everything by default

- **WHEN** a vault has no `plugins` section
- **THEN** every built-in plugin is active and every local plugin is inactive

#### Scenario: Disabling one plugin

- **WHEN** a vault lists a built-in plugin under `plugins.disabled`
- **THEN** that plugin does not contribute to the preview and the others stay
  active

#### Scenario: Enabling a local plugin

- **WHEN** a vault lists a local plugin under `plugins.enabled`
- **THEN** that local plugin may activate after explicit consent

#### Scenario: Reading both lists

- **WHEN** a local plugin is listed under both `plugins.enabled` and
  `plugins.disabled`
- **THEN** the disabled list wins and the plugin stays inactive

### Requirement: Invalid plugin entries

A malformed `plugins` section or a non-string disabled entry SHALL NOT block the
vault. The application SHALL keep the valid entries, ignore the invalid ones, and
report a readable warning.

#### Scenario: Rejecting a malformed section

- **WHEN** `plugins` is not a mapping
- **THEN** the vault opens with every plugin enabled and a warning is shown

#### Scenario: Rejecting a non-string entry

- **WHEN** `plugins.disabled` contains a number
- **THEN** the number is ignored and the remaining entries still apply

### Requirement: Wiki Folder Settings surface

The application SHALL provide a Wiki Folder Settings dialog, separate from
app-wide Preferences, that lists each built-in plugin with its name, version,
plugin API version, capabilities, and enabled status. Each plugin SHALL have an
on/off switch. The surface SHALL be keyboard reachable and have accessible
labels.

#### Scenario: Opening the dialog

- **WHEN** the Wiki Folder Settings action runs
- **THEN** a dialog lists the built-in plugins and their switches

#### Scenario: Toggling a plugin

- **WHEN** a plugin switch is turned off
- **THEN** the setting is written to `cartapacio.yaml` and the preview refreshes
  without restarting

### Requirement: Plugin diagnostics

The Wiki Folder Settings surface SHALL show plugin diagnostics, including
rejected registrations and runtime failures, with the plugin identifier and a
readable message. An empty state SHALL say that no plugin errors were reported.

#### Scenario: Showing a failure

- **WHEN** a plugin has reported a runtime failure
- **THEN** the diagnostics view names the plugin and the error

#### Scenario: Showing no failures

- **WHEN** no plugin diagnostic exists
- **THEN** the diagnostics view says there are no plugin errors
