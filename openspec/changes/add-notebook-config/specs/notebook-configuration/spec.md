# Spec Delta

## Purpose

Defines the optional `cartapacio.toml` notebook configuration file, its `initial_page` setting, validation and fallback behavior, and default file creation for new notebooks.

## ADDED Requirements

### Requirement: Notebook configuration file
A notebook MAY contain an optional `cartapacio.toml` file at its root. The file MUST be parsed as TOML, MUST NOT appear as a notebook page, and MUST support an optional `initial_page` string setting. Unknown TOML keys MUST be ignored. Opening an existing notebook without this file MUST NOT create it.

#### Scenario: Missing configuration uses defaults
- **WHEN** a notebook root has no `cartapacio.toml`
- **THEN** loading its configuration succeeds with no configured initial page and the notebook opens without creating a configuration file

#### Scenario: Configuration is not a page
- **WHEN** a notebook contains `cartapacio.toml` in its root
- **THEN** scanning the notebook does not list the configuration file as a page

#### Scenario: Unknown keys are ignored
- **WHEN** `cartapacio.toml` contains an unknown key alongside valid TOML
- **THEN** the file parses successfully without reporting that unknown key as an error

### Requirement: Configured initial page
`initial_page` MUST be a relative path inside the notebook to a `.md` page, appending `.md` when omitted. Absolute paths, parent traversal, empty or non-string values, and non-Markdown targets MUST be rejected. A valid readable configured page MUST open instead of the namesake page; missing, unreadable, or invalid configuration MUST show a toast and use the namesake fallback.

#### Scenario: Configured page with extension opens
- **WHEN** `cartapacio.toml` contains `initial_page = "home.md"` and that page exists and is readable
- **THEN** the application opens `home.md` when activating the notebook instead of the namesake page

#### Scenario: Configured nested page without extension opens
- **WHEN** `cartapacio.toml` contains `initial_page = "Projects/Inicio"` and `Projects/Inicio.md` exists and is readable
- **THEN** the application opens `Projects/Inicio.md` when activating the notebook

#### Scenario: Missing configured page falls back with warning
- **WHEN** `cartapacio.toml` names a page that does not exist in the notebook
- **THEN** the application shows a brief toast and uses the existing namesake initial-page behavior

#### Scenario: Unreadable configured page falls back with warning
- **WHEN** `cartapacio.toml` names an existing page whose content cannot be loaded
- **THEN** the application shows a brief toast and uses the existing namesake initial-page behavior without overwriting the file

#### Scenario: Invalid configuration uses defaults with warning
- **WHEN** `cartapacio.toml` has malformed TOML or an invalid `initial_page` value
- **THEN** the application shows a brief toast, leaves the file unchanged, and uses the existing namesake initial-page behavior

#### Scenario: Invalid initial page paths are rejected
- **WHEN** `initial_page` is absolute, contains a parent-directory component, is empty, is not a string, or targets a non-`.md` file
- **THEN** configuration parsing fails and the shell falls back to default behavior with a toast

### Requirement: Default configuration for new notebooks
When the user creates a new notebook through **New Notebook…**, the application MUST create a default `cartapacio.toml` in the notebook root containing commented guidance and an example `initial_page` entry, and MUST NOT overwrite an existing configuration file or add any other configuration or manifest file. If creating the default file fails, the application MUST show a brief toast and continue opening the notebook.

#### Scenario: New notebook gets default configuration
- **WHEN** the user creates a new notebook in an empty folder
- **THEN** `cartapacio.toml` exists in the notebook root with commented configuration guidance and the notebook opens normally

#### Scenario: Existing configuration is preserved
- **WHEN** the user creates a new notebook in a folder that already contains `cartapacio.toml`
- **THEN** the existing file content is left unchanged

#### Scenario: Default configuration failure is non-fatal
- **WHEN** the application cannot create `cartapacio.toml` for a new notebook
- **THEN** a brief toast is shown and the notebook still opens

#### Scenario: Existing notebook open does not create config
- **WHEN** the user opens an existing notebook with **Open Notebook…** and it has no `cartapacio.toml`
- **THEN** no `cartapacio.toml` is created
