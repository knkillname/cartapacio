# Spec Delta

## ADDED Requirements

### Requirement: Content header controls

The content header SHALL provide a sidebar toggle, a back button, a forward
button, an edit/preview toggle, a search button, and a page menu button. Icon
buttons SHALL expose a tooltip and an accessible label.

#### Scenario: Showing the header controls

- **WHEN** the window is built
- **THEN** all header controls exist and icon buttons have tooltips

#### Scenario: Edit toggle type

- **WHEN** the edit control is inspected
- **THEN** it is a `Gtk.ToggleButton` rather than a view switcher

### Requirement: Navigation history

Selecting a page or section SHALL append it to a history stack. Back SHALL move
to the previous entry, forward SHALL move to the next entry, and a new
selection after going back SHALL discard forward entries.

#### Scenario: Walking history

- **WHEN** a section and then a page are selected and Back is activated
- **THEN** the section is shown again and Forward returns to the page

#### Scenario: Truncating forward history

- **WHEN** a new selection is made after going back
- **THEN** the forward button becomes insensitive

#### Scenario: Disabling at the ends

- **WHEN** the first entry is shown
- **THEN** Back is insensitive, and Forward is insensitive at the last entry

### Requirement: Parent navigation

`Alt+Up` and the page menu's parent action SHALL open the current page's or
section's parent. A root selection SHALL remain unchanged.

#### Scenario: Returning to the parent section

- **WHEN** a child page under `Projects` is open and the parent action runs
- **THEN** the `Projects` section overview is shown

#### Scenario: Root has no parent

- **WHEN** a top-level section is open and the parent action runs
- **THEN** the current view and history stay unchanged

### Requirement: Breadcrumb title and subtitle

The content header SHALL show the selected name as its title and the node's
path as its subtitle. A page SHALL show its parent section path or the vault
name when it is at the root. The welcome and no-selection states SHALL clear
the subtitle.

#### Scenario: Page breadcrumb

- **WHEN** `Roadmap` inside `Projects` is opened
- **THEN** the title is `Roadmap` and the subtitle is `Projects`

#### Scenario: Root page breadcrumb

- **WHEN** a root page is opened
- **THEN** the subtitle is the Wiki Folder name

#### Scenario: Nested section breadcrumb

- **WHEN** `Projects/Design` is opened
- **THEN** the subtitle is `Projects / Design`

### Requirement: Standard shortcuts

The window SHALL bind `Alt+Left` to back, `Alt+Right` to forward, `Alt+Up` to
the parent, and `F9` to the sidebar toggle.

#### Scenario: Registering accelerators

- **WHEN** the window is built
- **THEN** the application reports the documented accelerators for each action

### Requirement: Page menu and placeholders

The page menu SHALL expose New Page and Go to Parent entries. Search and Edit
SHALL exist as actions and controls reserved for later changes.

#### Scenario: Inspecting the page menu

- **WHEN** the page menu is opened
- **THEN** New Page and Go to Parent actions are available

#### Scenario: Search placeholder

- **WHEN** the search button is activated
- **THEN** the reserved search action runs without error
