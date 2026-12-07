# app-shell Specification

## Purpose

Define how Cartapacio starts and presents its primary shell so later reader and editor features attach to a stable, launchable Adwaita window.

## Requirements

### Requirement: Application launch

Launching Cartapacio with `python -m cartapacio`, the installed `cartapacio`
console script, or `hatch run cartapacio` SHALL start one application instance
with the application ID `io.github.knkillname.Cartapacio` and present a primary
window.

#### Scenario: Launch without arguments

- **WHEN** the user runs `python -m cartapacio` with no arguments
- **THEN** one primary Cartapacio window is presented

#### Scenario: Installed command

- **WHEN** the package is installed and the user runs `cartapacio --version`
- **THEN** the command prints the application version and exits successfully

#### Scenario: Hatch task

- **WHEN** the user runs `hatch run cartapacio --version`
- **THEN** the task forwards the argument and prints the application version

#### Scenario: No GTK warnings on launch

- **WHEN** the application starts and presents its primary window
- **THEN** no GTK critical or warning messages are emitted

### Requirement: Primary window

The primary window SHALL be titled "Cartapacio" and be resizable. On first launch it SHALL open at 1100 by 720 pixels; on later launches it SHALL use the stored size and maximized state.

#### Scenario: Window properties

- **WHEN** the primary window is presented
- **THEN** its title is "Cartapacio" and it is resizable

#### Scenario: First launch

- **WHEN** no stored window state exists
- **THEN** the window opens at 1100 by 720 pixels and is not maximized

#### Scenario: Restored window state

- **WHEN** a stored size and maximized state exist
- **THEN** the window opens with that size and maximized state

### Requirement: Window state persistence

The application SHALL store the primary window's width, height, and maximized state when the window closes, and SHALL NOT overwrite the stored size while the window is maximized.

#### Scenario: Saving size on close

- **WHEN** the user resizes the window and closes it
- **THEN** the new width and height are stored

#### Scenario: Saving while maximized

- **WHEN** the user closes a maximized window
- **THEN** the maximized state is stored and the previous unmaximized size is retained

### Requirement: Appearance preference

The application SHALL persist an appearance preference with the values `follow-system`, `light`, and `dark`, defaulting to `follow-system`, and SHALL apply it at startup.

#### Scenario: Following the system

- **WHEN** the appearance preference is `follow-system`
- **THEN** the application follows the system colour scheme

#### Scenario: Forcing dark

- **WHEN** the appearance preference is `dark`
- **THEN** the application uses the dark colour scheme even if the system prefers light

#### Scenario: Forcing light

- **WHEN** the appearance preference is `light`
- **THEN** the application uses the light colour scheme even if the system prefers dark

### Requirement: Welcome placeholder

The primary window SHALL contain a header bar and a placeholder page whose title is "Cartapacio" and whose guidance text is "Open a Wiki Folder to begin".

#### Scenario: Placeholder content

- **WHEN** the primary window is presented without a vault
- **THEN** the window shows a header bar and the welcome placeholder with the expected title and guidance text

### Requirement: Close and quit actions

The primary window SHALL provide a close action bound to `Ctrl+W`, and the application SHALL provide a quit action bound to `Ctrl+Q`.

#### Scenario: Closing the window from the keyboard

- **WHEN** the user presses `Ctrl+W` while the primary window is focused
- **THEN** the primary window closes

#### Scenario: Quitting the application from the keyboard

- **WHEN** the user presses `Ctrl+Q` while the primary window is focused
- **THEN** the application quits

### Requirement: Version and help options

`--version` SHALL print the application version as `cartapacio <version>` and exit successfully without opening a window. `--help` SHALL print usage that lists the available options and exit successfully.

#### Scenario: Printing the version

- **WHEN** the user runs `python -m cartapacio --version`
- **THEN** the command prints `cartapacio <version>` and exits with status 0

#### Scenario: Printing help

- **WHEN** the user runs `python -m cartapacio --help`
- **THEN** the command prints usage listing `--version`, `--vault`, and `--debug` and exits with status 0

### Requirement: Vault and debug options

The command line SHALL accept `--vault PATH` and `--debug`. Accepting either option SHALL NOT change the welcome placeholder in this capability.

#### Scenario: Passing a vault path

- **WHEN** the user runs the shell with `--vault` and a directory path
- **THEN** the application starts and still shows the welcome placeholder

#### Scenario: Passing the debug flag

- **WHEN** the user runs the shell with `--debug`
- **THEN** the application starts and still shows the welcome placeholder

### Requirement: Last vault persistence

The application SHALL store the directory passed with `--vault` as the last vault path. Storing it SHALL NOT change the welcome placeholder until vault loading is implemented.

#### Scenario: Remembering a vault path

- **WHEN** the user launches the application with `--vault` and a directory
- **THEN** the directory is stored as the last vault path
- **AND** the welcome placeholder still appears

### Requirement: Invalid command-line arguments

The command line SHALL reject unknown options with a non-zero exit status and a usage message.

#### Scenario: Rejecting an unknown option

- **WHEN** the user runs the shell with an unrecognized option
- **THEN** the command prints a usage message and exits with a non-zero status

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
