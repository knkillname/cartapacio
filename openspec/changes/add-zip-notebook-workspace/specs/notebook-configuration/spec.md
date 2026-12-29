## ADDED Requirements

### Requirement: Archive notebook default configuration
Creating a new `.zip` notebook through **New Notebook…** MUST store a default `cartapacio.toml` entry with explicit own defaults and no pinned capability or plugin values; existing configuration MUST NOT be overwritten, and creation failure MUST leave no partial entry or archive and show a toast while opening the notebook.

#### Scenario: New ZIP notebook gets default configuration
- **WHEN** the user creates a new notebook at a new `.zip` path
- **THEN** `cartapacio.toml` exists at the archive root with explicit `[journal] folder = "Journal"`, empty `ignored_folders`, commented optional examples, and no pinned capability or plugin values

#### Scenario: New ZIP notebook stores configuration inside the archive
- **WHEN** the user creates a new `.zip` notebook path
- **THEN** the archive contains a root `cartapacio.toml` entry and no other configuration or manifest file or sidecar file is created

#### Scenario: Existing ZIP configuration is preserved
- **WHEN** the user creates or opens a notebook whose `.zip` archive already contains `cartapacio.toml`
- **THEN** the existing entry content is left unchanged

#### Scenario: Archive default configuration failure is non-fatal
- **WHEN** the application cannot create `cartapacio.toml` for a new `.zip` notebook
- **THEN** a brief toast is shown, no partial configuration entry or archive remains, and the notebook still opens

#### Scenario: Existing archive open does not create config
- **WHEN** the user opens an existing `.zip` notebook with **Open Notebook…** and it has no `cartapacio.toml`
- **THEN** no `cartapacio.toml` entry is created and the archive is left unchanged
