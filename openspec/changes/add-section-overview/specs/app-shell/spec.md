# Spec Delta

## ADDED Requirements

### Requirement: Section overview list

Selecting a section SHALL show its child sections and pages in order. Each row
SHALL show the child's icon and name, and sections with children SHALL show a
chevron.

#### Scenario: Showing child sections and pages

- **WHEN** the `Projects` section is selected
- **THEN** its rows show `Design`, `Roadmap`, and `roadmap` in order

#### Scenario: Showing a chevron for a child section

- **WHEN** a child section has children
- **THEN** its row shows a chevron

### Requirement: Open a child from the overview

Activating a page row SHALL show the page placeholder. Activating a section row
SHALL show that section's overview.

#### Scenario: Opening a child page

- **WHEN** the `Roadmap` row is activated
- **THEN** the content shows the page placeholder titled `Roadmap`

#### Scenario: Opening a child section

- **WHEN** the `Design` row is activated
- **THEN** the content shows the `Design` section overview

### Requirement: Empty section state

A section with no children SHALL show an `Adw.StatusPage` titled "Empty
Section".

#### Scenario: Selecting an empty section

- **WHEN** a section with no children is selected
- **THEN** the overview shows the Empty Section placeholder

### Requirement: Section header title and breadcrumb

The content header SHALL show the selected section name as its title and the
section path as its subtitle.

#### Scenario: Showing a nested breadcrumb

- **WHEN** `Projects/Design` is selected
- **THEN** the title is `Design` and the subtitle is `Projects / Design`

### Requirement: New Page action on sections

The section overview SHALL show a "New Page" action that stays available for
the later create-page dialog.

#### Scenario: Showing the action

- **WHEN** a section overview is visible
- **THEN** the New Page button and `win.new-page` action exist
