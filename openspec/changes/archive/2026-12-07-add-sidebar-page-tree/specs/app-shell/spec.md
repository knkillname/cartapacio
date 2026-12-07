# Spec Delta

## ADDED Requirements

### Requirement: Sidebar page tree

A loaded vault SHALL populate the sidebar with its sections and pages in the
scanner's order. Sections SHALL use a folder icon and pages a page icon, and
both SHALL expose expanders when they have children.

#### Scenario: Showing the fixture tree

- **WHEN** the basic fixture is loaded
- **THEN** the sidebar shows `Projects` as a section and its child pages

#### Scenario: Expanding a section

- **WHEN** a section with children is expanded
- **THEN** its child sections and pages appear in order

#### Scenario: Hiding invalid files

- **WHEN** a vault contains ignored Markdown files
- **THEN** they do not appear in the sidebar

### Requirement: Sidebar selection

Selecting a section SHALL show the section placeholder. Selecting a page SHALL
show the page placeholder. The content title SHALL show the selected name.

#### Scenario: Selecting a page

- **WHEN** a page row is selected
- **THEN** the content stack shows the page placeholder and the title is the page name

#### Scenario: Selecting a section

- **WHEN** a section row is selected
- **THEN** the content stack shows the section placeholder and the title is the section name

### Requirement: Empty sidebar state

The sidebar SHALL show an `Adw.StatusPage` when no vault is loaded or when the
loaded vault has no pages.

#### Scenario: No vault

- **WHEN** no vault is loaded
- **THEN** the sidebar shows the no-vault placeholder

#### Scenario: Empty vault

- **WHEN** a vault with no pages is loaded
- **THEN** the sidebar shows an "Empty Wiki Folder" placeholder

### Requirement: Persist sidebar expansion

Expanded section paths SHALL be stored in settings and restored when the same
vault is loaded again.

#### Scenario: Saving expansion

- **WHEN** a section is expanded
- **THEN** its path is stored in the expanded-sections setting

#### Scenario: Restoring expansion

- **WHEN** the application relaunches with the same vault and settings
- **THEN** the saved section is expanded

### Requirement: F9 toggles the sidebar

F9 SHALL activate the existing sidebar toggle action.

#### Scenario: Pressing F9

- **WHEN** F9 is pressed
- **THEN** the sidebar visibility toggles
