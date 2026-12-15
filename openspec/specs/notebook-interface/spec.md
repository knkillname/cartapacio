# notebook-interface Specification

## Purpose
Defines the GNOME HIG-compliant application shell, sidebar notebook index, primary menu, placeholder pages, keyboard and accessibility behavior, and non-disruptive feedback.

## Requirements

### Requirement: GNOME HIG main window
The application MUST present the notebook workspace in a resizable libadwaita main window with a header bar, a sidebar navigation area, and a content area that follow GNOME Human Interface Guidelines, use the system light or dark style, default to a size suited to editing, and remain usable at 1024×600.

#### Scenario: Standard window layout
- **WHEN** the application starts in a graphical GNOME session
- **THEN** a resizable window shows a header bar, a sidebar navigation area, and a content area styled for the active system color scheme at a default size suited to editing

#### Scenario: Minimum desktop size
- **WHEN** the window is resized to 1024×600
- **THEN** all controls remain reachable and the content area remains usable

#### Scenario: Narrow window layout
- **WHEN** the window is narrowed to a compact width
- **THEN** the sidebar collapses while remaining reachable from a header bar control and the content area stays usable

### Requirement: Sidebar notebook index
The sidebar MUST display the active notebook's folder sections and Markdown notes as a nested navigation index matching the discovered folder hierarchy.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested folders and notes is opened
- **THEN** the sidebar shows each folder as a nested section containing its notes

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no notes, with Open Notebook… and New Notebook… actions on the no-notebook page. The no-notebook page MUST use a color illustration, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no Markdown notes
- **THEN** the content area shows a neutral symbolic placeholder page with a heading and guidance indicating that the notebook has no notes

### Requirement: Empty folder placeholder
When no note is open and the user selects a sidebar folder that contains no notes, the content area MUST show an Empty Folder placeholder with a `New Note…` action that opens the New Note dialog targeting that folder. Selecting a folder while a note is open or the Tasks view is active MUST keep the current content visible.

#### Scenario: Empty folder selected
- **WHEN** no note is open and the user selects a sidebar folder that contains no notes
- **THEN** the content area shows an Empty Folder placeholder with a `New Note…` action

#### Scenario: New Note from empty folder placeholder
- **WHEN** the user activates `New Note…` on the Empty Folder placeholder and confirms a title
- **THEN** the note is created inside the selected folder and opened for editing

#### Scenario: Folder selected while note is open
- **WHEN** a note is open and the user selects a sidebar folder
- **THEN** the current note stays visible and the folder becomes the target section for new notes

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `New Folder…`, `Today's Journal`, `Journal for Date…`, and `About Cartapacio`. `New Folder…` MUST be insensitive when no notebook is open.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `New Folder…`, `Today's Journal`, `Journal for Date…`, and `About Cartapacio`

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon

### Requirement: Keyboard shortcuts and accessible controls
The Open Notebook action MUST support `Ctrl+O`, and all primary window controls MUST have accessible names, header bar controls MUST have tooltips, and every action MUST be operable using only the keyboard.

#### Scenario: Open shortcut works
- **WHEN** the user presses `Ctrl+O`
- **THEN** the notebook folder chooser opens

#### Scenario: Keyboard-only navigation
- **WHEN** the user navigates with Tab, Shift+Tab, Return, Space, Esc, and F10
- **THEN** every notebook action and menu can be reached, activated, and dismissed with a logical focus order

#### Scenario: Accessible labels and tooltips
- **WHEN** window controls and menu items are inspected with accessibility tools
- **THEN** each control exposes a short descriptive accessible name and header bar controls expose a tooltip in header capitalization

### Requirement: Accessible visual presentation
The interface MUST remain readable in high-contrast mode and with large text settings, and MUST NOT use color alone to distinguish states.

#### Scenario: High contrast and large text
- **WHEN** high-contrast mode or large text is enabled in the system accessibility settings
- **THEN** labels, icons, focus indicators, and state cues remain readable and distinguishable

### Requirement: Non-disruptive open feedback
When opening or scanning a notebook fails, the application MUST show a brief toast error message and keep the current notebook or placeholder state intact without opening a modal dialog.

#### Scenario: Failed notebook open
- **WHEN** the user chooses a folder that cannot be loaded as a notebook
- **THEN** a short toast error message appears and the previous notebook or placeholder page remains unchanged

### Requirement: Restore last notebook and window size
The application MUST remember the last opened notebook and restore its window size and maximized state on the next launch using local user state outside the notebook, and MUST NOT attempt to restore window position.

#### Scenario: Reopen last notebook on startup
- **WHEN** the application starts after a notebook was previously opened and that folder is readable
- **THEN** the application opens that notebook with the previous window size and maximized state

#### Scenario: Last notebook unavailable
- **WHEN** the remembered notebook folder is missing or unreadable at startup
- **THEN** the application shows the no-notebook placeholder page with a brief toast and does not write to the notebook folder

#### Scenario: State does not modify notebook folder
- **WHEN** the user opens notebooks and changes window size
- **THEN** no state or configuration files are created inside the notebook folder
