# page-creation Specification

## Purpose

Create valid Cartapacio pages from the application while refusing invalid names and collisions and opening the result for editing.

## Requirements

### Requirement: Create a valid page

Creating a page SHALL write a Markdown file with the contract front matter and
an H1 for its display name. The page SHALL be placed at the selected location
or the vault root.

#### Scenario: Creating a root page

- **WHEN** `Notes` is created at the vault root
- **THEN** `Notes.md` contains the contract header and `# Notes`

#### Scenario: Creating a section page

- **WHEN** `Notes` is created inside `Projects`
- **THEN** `Projects/Notes.md` is written

### Requirement: Create namespaces lazily

Creating a page SHALL create missing namespace directories only when the page
is inside them. Creating a top-level page SHALL NOT create a same-named
directory.

#### Scenario: Creating a child page

- **WHEN** `w/Child` is created and `w/` does not exist
- **THEN** `w/Child.md` exists

#### Scenario: Creating a top-level page

- **WHEN** `w` is created without children
- **THEN** `w.md` exists and `w/` is not created

### Requirement: Refuse collisions

Page creation SHALL refuse an existing page, a case-insensitive page collision,
and an existing directory with the same name. A refused creation SHALL leave
the vault unchanged.

#### Scenario: Duplicate page

- **WHEN** `Notes` already exists and `Notes` is created again
- **THEN** creation fails with a collision error

#### Scenario: Case-only collision

- **WHEN** `Notes` exists and `notes` is created
- **THEN** creation fails with a collision error

#### Scenario: Directory collision

- **WHEN** a `w/` namespace directory exists and page `w` is created
- **THEN** creation fails with a collision error

### Requirement: Validate the parent

Creation SHALL fail with a not-found error when the selected parent is neither
a directory nor an existing page namespace.

#### Scenario: Missing location

- **WHEN** a page is created under a missing section
- **THEN** creation fails with a not-found error

### Requirement: New Page dialog

The New Page action SHALL present an `Adw.Dialog` with a page-name entry, a
location picker, a path preview, a validation message, Cancel, and Create. The
name entry SHALL receive focus.

#### Scenario: Opening the dialog

- **WHEN** the New Page action runs
- **THEN** the dialog shows the name entry, location picker, preview, and buttons

#### Scenario: Invalid name

- **WHEN** the name contains a space
- **THEN** Create is insensitive and the dialog explains the name rule

#### Scenario: Collision

- **WHEN** the name matches an existing page
- **THEN** Create is insensitive and the dialog reports the collision

#### Scenario: Return creates

- **WHEN** the name is valid and Return is pressed
- **THEN** the page is created

### Requirement: Location preselection

The dialog SHALL preselect the current section. When creating a child page, it
SHALL preselect the current page namespace.

#### Scenario: Section preselection

- **WHEN** the New Page action runs from `Projects`
- **THEN** the location picker shows `Projects`

#### Scenario: Child page preselection

- **WHEN** New Child Page runs from `Home`
- **THEN** the location picker shows `Home`

### Requirement: Actions and accelerators

`win.new-page` SHALL be bound to `Ctrl+N` and SHALL open the New Page dialog.
`win.new-child-page` SHALL open it for the current page namespace.

#### Scenario: Pressing Ctrl+N

- **WHEN** `Ctrl+N` is pressed
- **THEN** the New Page dialog opens

### Requirement: Open the result in edit

A successful creation SHALL rescan the vault, open the new page, switch to Edit,
and show a "Page Created" toast. Cancel SHALL leave the vault unchanged.

#### Scenario: Opening the created page

- **WHEN** a page is created
- **THEN** it is shown in Edit mode and a confirmation toast appears

#### Scenario: Cancelling

- **WHEN** the dialog is cancelled
- **THEN** no file is created
