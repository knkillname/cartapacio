# Spec Delta

## ADDED Requirements

### Requirement: Adaptive two-pane layout

The primary window SHALL present a sidebar and a content pane using
`Adw.NavigationSplitView`. The sidebar SHALL collapse automatically at narrow
widths and the content header SHALL provide a control that returns to the
sidebar.

#### Scenario: Showing both panes

- **WHEN** the window is wide
- **THEN** the sidebar and content pane are both visible

#### Scenario: Returning from collapsed content

- **WHEN** the split view is showing content and the sidebar control is activated
- **THEN** the sidebar becomes visible

### Requirement: Placeholder state stack

The content pane SHALL show exactly one placeholder state: welcome,
no-selection, section, or page. The no-selection state SHALL use
`Adw.StatusPage` with title "No Page Selected".

#### Scenario: No vault

- **WHEN** no valid Wiki Folder is loaded
- **THEN** the welcome placeholder is visible

#### Scenario: Vault without a selection

- **WHEN** a valid Wiki Folder is loaded and no page is selected
- **THEN** the no-selection placeholder is visible

#### Scenario: Section and page placeholders

- **WHEN** a section or page is selected before their views exist
- **THEN** the matching section or page placeholder is visible

### Requirement: Load a real vault

A valid `--vault` path SHALL be loaded as the window's Wiki Folder and SHALL
show the no-selection state. A missing or non-directory path SHALL leave the
welcome state.

#### Scenario: Loading a fixture vault

- **WHEN** the application starts with `--vault tests/fixtures/vaults/basic`
- **THEN** the window exposes that vault and shows no-selection

#### Scenario: Invalid vault path

- **WHEN** the application starts with a path that is not a directory
- **THEN** the welcome placeholder remains

### Requirement: Welcome Open Folder action

The welcome placeholder SHALL include an "Open Folder" button wired to a
window action. Activating the action SHALL ask for a folder and load it when a
directory is selected.

#### Scenario: Presenting the welcome action

- **WHEN** the welcome placeholder is visible
- **THEN** it contains an Open Folder action

#### Scenario: Opening a folder

- **WHEN** the folder dialog returns a directory
- **THEN** the window loads that directory and shows no-selection

### Requirement: Header placeholders

The sidebar and content panes SHALL each have a header bar with a window title.
The content title SHALL reflect the current placeholder state.

#### Scenario: Content title without a selection

- **WHEN** a vault is loaded and no page is selected
- **THEN** the content title is "No Page Selected"

#### Scenario: Content title on page state

- **WHEN** the page placeholder is shown
- **THEN** the content title is "Page"
