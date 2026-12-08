# vault-settings Specification

## Purpose

Give each vault a visible, versioned settings file for deliberate overrides while
keeping application defaults and high-churn state outside the vault.

## Requirements

### Requirement: Versioned vault settings file

A vault SHALL be able to carry an optional `cartapacio.yaml` at its root with an
integer `schema-version` and only documented settings. A missing file SHALL be
valid and SHALL use application defaults.

#### Scenario: Opening a vault without settings

- **WHEN** a vault has no `cartapacio.yaml`
- **THEN** the application uses its GSettings defaults and reports no warning

#### Scenario: Opening a vault with settings

- **WHEN** a vault has a valid `cartapacio.yaml`
- **THEN** its overrides apply to that vault

### Requirement: Per-vault appearance override

The settings file SHALL accept an `appearance` choice of `follow-system`,
`light`, or `dark`. When present, it SHALL take precedence over the app-wide
appearance preference while that vault is open.

#### Scenario: Overriding the app appearance

- **WHEN** the app default is light and the vault file says `dark`
- **THEN** the open vault uses the dark colour scheme

#### Scenario: Falling back to the app default

- **WHEN** the vault file has no appearance key
- **THEN** the app-wide appearance preference applies

### Requirement: Safe fallback on invalid settings

A malformed file, unsupported schema version, unreadable file, or invalid field
SHALL NOT block the vault. The application SHALL open the vault with safe
defaults and SHALL report a readable warning.

#### Scenario: Opening a malformed file

- **WHEN** `cartapacio.yaml` is not valid YAML
- **THEN** the vault opens with defaults and a warning is shown

#### Scenario: Rejecting an invalid appearance

- **WHEN** `appearance` is not one of the documented choices
- **THEN** the app default applies and a warning names the invalid field

### Requirement: Write preservation

When the application writes a setting, it SHALL merge into the existing YAML
mapping and SHALL preserve unknown keys. It SHALL NOT write app-only or
high-churn state such as window geometry, expanded sections, the last-opened
vault, or plugin install paths.

#### Scenario: Keeping unknown keys

- **WHEN** the application updates a setting in a file that has an unknown key
- **THEN** the unknown key and its value remain in the file

#### Scenario: Resizing the window

- **WHEN** the user resizes the window or expands a section
- **THEN** `cartapacio.yaml` is not rewritten
