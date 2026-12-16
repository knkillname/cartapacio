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

## ADDED Requirements

### Requirement: Open initial notebook page
Whenever a notebook becomes active, the application MUST open its initial page: a valid configured `initial_page` first, otherwise a namesake page. Namesake resolution prefers the notebook folder name, then its slugified form, then a page whose name slugifies to the same value; if none exists, create one titled with the folder name in Edit view.

#### Scenario: Configured initial page takes precedence
- **WHEN** the notebook has a readable configured `initial_page` and also a namesake page
- **THEN** the application opens the configured page instead of the namesake page

#### Scenario: Existing namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page with a Markdown content file
- **THEN** the application opens that page in Read view and marks it active in the sidebar

#### Scenario: Slugged namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page after slugification
- **THEN** the application opens that page instead of showing the page-selection placeholder

#### Scenario: Missing namesake page is created and opened in Edit
- **WHEN** the user opens a notebook that has other pages but no top-level page matching the notebook folder name
- **THEN** the application creates a new top-level page titled with the notebook folder name, including its leading level-one heading, and opens it in Edit view with the title field focused

#### Scenario: Matching implicit directory page opens as a draft
- **WHEN** the notebook contains a top-level directory matching the notebook folder name without a sibling `.md` content file
- **THEN** the application opens that implicit page as an Edit draft without creating its `.md` file

#### Scenario: Matching malformed page is not overwritten
- **WHEN** a matching namesake page exists but cannot be loaded because its front matter is malformed
- **THEN** the application shows the existing malformed-page error state and does not create or overwrite a duplicate page

#### Scenario: Restored notebook opens its initial page
- **WHEN** the application restores the last notebook on startup
- **THEN** the initial namesake page opens using the same existing-or-create behavior
