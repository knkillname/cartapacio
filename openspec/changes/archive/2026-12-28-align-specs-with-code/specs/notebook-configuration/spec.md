# Spec Delta

## MODIFIED Requirements

### Requirement: Default configuration for new notebooks
When the user creates a new notebook through **New Notebook…**, the application MUST create a default `cartapacio.toml` with explicit `[journal] folder = "Journal"` and empty `ignored_folders`, commented optional examples, and no pinned capability/plugin values. Existing configuration MUST NOT be overwritten and no other config or manifest file created. Creation failure MUST leave no partial file, show a toast, and still open the notebook.

#### Scenario: New notebook gets default configuration
- **WHEN** the user creates a new notebook in an empty folder
- **THEN** `cartapacio.toml` exists in the notebook root with explicit own default settings, commented optional examples, and no pinned capability or plugin values

#### Scenario: Existing configuration is preserved
- **WHEN** the user creates a new notebook in a folder that already contains `cartapacio.toml`
- **THEN** the existing file content is left unchanged

#### Scenario: Default configuration failure is non-fatal
- **WHEN** the application cannot create `cartapacio.toml` for a new notebook
- **THEN** a brief toast is shown, no partial configuration file remains, and the notebook still opens

#### Scenario: Existing notebook open does not create config
- **WHEN** the user opens an existing notebook with **Open Notebook…** and it has no `cartapacio.toml`
- **THEN** no `cartapacio.toml` is created
