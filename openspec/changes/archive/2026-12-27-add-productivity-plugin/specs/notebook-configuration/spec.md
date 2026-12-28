# Spec Delta

## MODIFIED Requirements

### Requirement: Notebook configuration file
A notebook MAY contain an optional `cartapacio.toml` file at its root. The file MUST be parsed as TOML without a version field, MUST NOT appear as a notebook page, and MUST support top-level `initial_page` and `ignored_folders`, `[journal] folder`, `[page] template`, `[productivity]` layout paths, `[capabilities]`, and `[plugins]` settings. Unknown keys MUST be ignored. Opening an existing notebook without this file MUST NOT create it.

#### Scenario: Missing configuration uses defaults
- **WHEN** a notebook root has no `cartapacio.toml`
- **THEN** loading its configuration succeeds with default values and the notebook opens without creating a configuration file

#### Scenario: Configuration is not a page
- **WHEN** a notebook contains `cartapacio.toml` in its root
- **THEN** scanning the notebook does not list the configuration file as a page

#### Scenario: Unknown keys are ignored
- **WHEN** `cartapacio.toml` contains an unknown key alongside valid TOML
- **THEN** the file parses successfully without reporting that unknown key as an error

#### Scenario: Supported settings are read
- **WHEN** `cartapacio.toml` sets `initial_page`, `ignored_folders`, `[journal] folder`, `[page] template`, `[productivity]` layout paths, `[capabilities]`, and `[plugins]` with valid values
- **THEN** the loaded configuration exposes the normalized values for every supported setting
