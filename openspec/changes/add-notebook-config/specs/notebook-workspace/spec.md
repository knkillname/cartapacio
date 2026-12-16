# Spec Delta

## MODIFIED Requirements

### Requirement: Start a notebook in an empty folder
The application MUST accept an existing empty folder as a new notebook, create its default `cartapacio.toml` notebook configuration file, and MUST NOT create any other configuration or manifest files. On activation it MUST open the notebook's initial namesake page, creating a new top-level page titled with the notebook folder name and opening it in Edit view when that page does not exist.

#### Scenario: Empty folder becomes a notebook
- **WHEN** the user selects an empty folder as a new notebook
- **THEN** the notebook opens, its initial page behavior runs, and a default `cartapacio.toml` is created in the folder root

#### Scenario: No other configuration or manifest files are created
- **WHEN** the user selects an empty folder as a new notebook
- **THEN** the only non-page file created in the folder is `cartapacio.toml`, the only Markdown page file created is the initial page, and no other configuration or manifest file is added

#### Scenario: Existing notebook open leaves folder unchanged
- **WHEN** the user opens an existing notebook without `cartapacio.toml`
- **THEN** the notebook opens without creating a `cartapacio.toml` file
