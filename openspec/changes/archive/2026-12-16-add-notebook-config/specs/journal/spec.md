# Spec Delta

## MODIFIED Requirements

### Requirement: Journal note location
Journal notes MUST be stored at `<folder>/YYYY/MM/YYYY-MM-DD.md` relative to the notebook root, where `<folder>` defaults to `Journal` and MAY be configured per notebook with `[journal] folder`, using zero-padded year, month, and day and creating missing folders when needed.

#### Scenario: Date maps to journal path
- **WHEN** no journal folder is configured and a journal note is created for 2026-12-14
- **THEN** the file is stored at `Journal/2026/12/2026-12-14.md` and any missing folders on that path exist

#### Scenario: Date maps to configured journal path
- **WHEN** `cartapacio.toml` sets `[journal] folder = "Diario"` and a journal note is created for 2026-12-14
- **THEN** the file is stored at `Diario/2026/12/2026-12-14.md` and any missing folders on that path exist

#### Scenario: Invalid or ignored journal folder uses default
- **WHEN** `[journal] folder` is invalid or points inside an ignored folder
- **THEN** a brief toast is shown and the journal note is stored under the default `Journal` folder

### Requirement: Journal notes integrate with the notebook
Journal notes MUST appear as normal notes in the sidebar under their configured journal folder (or `Journal` by default), year, and month sections and use the existing Read/Edit page views, autosave, and note actions.

#### Scenario: Journal note appears in the sidebar
- **WHEN** a journal note is created
- **THEN** the sidebar shows it nested under its journal folder, year section, and month section, and it can be read, edited, and autosaved like any other note

#### Scenario: Configured journal folder appears in the sidebar
- **WHEN** the configured journal folder is `Diario` and a journal note exists for 2026-12-14
- **THEN** the sidebar shows it nested under `Diario`, the year section, and the month section
