# local-plugins Specification

## Purpose

Let a reader install a local plugin once for the user and enable it per vault
only after reviewing its identity, capabilities, and privilege model.

## Requirements

### Requirement: Per-user plugin discovery

The application SHALL discover local plugins from one documented per-user
Cartapacio plugin folder. It SHALL not use Python entry points, installed
packages, or network sources. A plugin SHALL live in its own directory with a
manifest and an entry module.

#### Scenario: Discovering a plugin

- **WHEN** the per-user folder contains a valid plugin directory
- **THEN** the plugin appears in the plugin settings even before it is enabled

#### Scenario: Installing once

- **WHEN** a plugin is installed into the per-user folder
- **THEN** every vault can see it

### Requirement: Manifest and compatibility validation

A local plugin SHALL provide a manifest with an identifier, name, author,
version, API version, entry module, description, and capabilities. The
application SHALL reject a plugin with a missing field, an incompatible API
version, an invalid identifier, a duplicate identifier, an entry outside its
directory, or an unknown or undeclared capability. Rejection SHALL produce a
readable diagnostic and SHALL NOT activate the plugin.

#### Scenario: Rejecting an incompatible API

- **WHEN** a plugin declares a different plugin API major version
- **THEN** it is rejected with a diagnostic naming the required and provided
  versions

#### Scenario: Rejecting an undeclared capability

- **WHEN** a plugin makes a contribution its manifest does not declare
- **THEN** it is rejected with a diagnostic naming the capability

#### Scenario: Rejecting a duplicate identifier

- **WHEN** two plugin directories declare the same identifier
- **THEN** the first directory in stable order is kept and the duplicate is
  reported

### Requirement: Disabled by default and explicit consent

Every local plugin SHALL start disabled for every vault. Enabling one SHALL
require an explicit consent dialog that names the plugin, author, version,
capabilities, and the fact that it runs in-process with application privileges.
Declining SHALL leave the plugin disabled and SHALL NOT write the enabled list.

#### Scenario: Initial state

- **WHEN** a vault opens with a valid local plugin installed
- **THEN** the local plugin switch is off and its contributions are absent

#### Scenario: Granting consent

- **WHEN** the reader confirms the consent dialog
- **THEN** the plugin is enabled for that vault and its contributions apply

#### Scenario: Declining consent

- **WHEN** the reader cancels the consent dialog
- **THEN** the switch returns to off and the settings file keeps the plugin
  disabled

### Requirement: Per-vault enablement

The vault settings file SHALL store the enabled local plugin identifiers under
`plugins.enabled`. Enabling a plugin in one vault SHALL NOT enable it in another
vault. Invalid entries SHALL produce a settings warning and safe defaults.

#### Scenario: Enabling in one vault

- **WHEN** a local plugin is enabled in vault A
- **THEN** vault B still lists it as disabled

#### Scenario: Persisting the choice

- **WHEN** a local plugin is enabled or disabled
- **THEN** `cartapacio.yaml` records the enabled list

### Requirement: Install and remove flows

The application SHALL install a plugin directory into the per-user folder and
SHALL remove a local plugin directory. Installation SHALL validate the source
before copying it. Removal SHALL be available only when the plugin is disabled
or SHALL disable it first. Removing a plugin SHALL remove its contributions after
the host is rebuilt.

#### Scenario: Installing a plugin

- **WHEN** the reader chooses a valid plugin directory
- **THEN** it is copied into the per-user folder, disabled, and listed

#### Scenario: Removing a plugin

- **WHEN** the reader removes a local plugin
- **THEN** its directory is deleted and its contributions disappear

### Requirement: Failure isolation and diagnostics

A manifest error, import error, activation error, or contribution error SHALL
become a readable diagnostic and SHALL NOT crash the application or blank the
preview. Diagnostics SHALL appear in the existing plugin diagnostics surface.

#### Scenario: A crashing plugin

- **WHEN** a local plugin raises while rendering
- **THEN** the page shows the normal inline plugin warning and the rest of the
  page renders

#### Scenario: An import error

- **WHEN** a local plugin entry module fails to import
- **THEN** the settings list marks the plugin unavailable with a diagnostic

### Requirement: Capability boundary

A local plugin SHALL only use the same contribution hooks as built-in plugins.
It SHALL NOT be able to add a remote asset source or run parent-page scripts.

#### Scenario: No remote assets

- **WHEN** a local plugin is enabled
- **THEN** the preview still blocks remote asset sources and parent-page scripts

### Requirement: Compatibility policy and authoring guide

The documentation SHALL state the plugin API compatibility policy, describe the
manifest and entry contract, list capabilities, and explain the lack of process
sandboxing and the future sandboxed tier.

#### Scenario: Writing a plugin

- **WHEN** a plugin author reads the developer guide
- **THEN** the guide explains every manifest field and contribution hook
