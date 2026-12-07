# newer-schema Specification

## Purpose

Open pages from newer application versions safely without modifying their data.

## Requirements

### Requirement: Recognize newer schemas

A page whose `schema-version` is greater than the supported version SHALL be
recognized as a page and SHALL remain readable.

#### Scenario: Opening a newer page

- **WHEN** a page declares schema version 2 and the app supports 1
- **THEN** the page opens and is marked unsupported

### Requirement: Newer-format banner

The window SHALL show a persistent "Newer Page Format" banner with Details for
an unsupported page.

#### Scenario: Showing details

- **WHEN** Details is activated
- **THEN** a dialog names the page version and the supported version and explains read-only mode

### Requirement: Read-only controls

Editing, save, rename, move, delete, child creation, and attachments SHALL be
unavailable for an unsupported page.

#### Scenario: Inspecting controls

- **WHEN** a newer page is open
- **THEN** the edit toggle and page menu are insensitive and page actions do nothing

### Requirement: No filesystem writes

Opening or interacting with an unsupported page SHALL NOT write the file.

#### Scenario: Opening a newer page

- **WHEN** a newer page is opened and left idle
- **THEN** its size and modification time do not change

### Requirement: Older schemas remain editable

Supported schemas SHALL keep the normal editing controls.

#### Scenario: Returning to a supported page

- **WHEN** an older page is opened after a newer one
- **THEN** the edit toggle and page menu are sensitive again

### Requirement: Search remains available

Newer page bodies SHALL remain indexed for search.

#### Scenario: Searching newer content

- **WHEN** a newer page contains a search term
- **THEN** the term can be found without modifying the page
