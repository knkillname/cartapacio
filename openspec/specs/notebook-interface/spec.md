# notebook-interface Specification

## Purpose
Defines the GNOME HIG-compliant application shell, sidebar notebook index, primary menu, placeholder pages, keyboard and accessibility behavior, and non-disruptive feedback.

## Requirements

### Requirement: GNOME HIG main window
The application MUST present the notebook workspace in a resizable libadwaita main window with a header bar, a sidebar navigation area, and a content area that follow GNOME Human Interface Guidelines, use the active Adwaita light or dark style determined by Automatic or the selected color theme, default to a size suited to editing, and remain usable at 1024×600.

#### Scenario: Standard window layout
- **WHEN** the application starts in a graphical GNOME session
- **THEN** a resizable window shows a header bar, a sidebar navigation area, and a content area styled for the active Adwaita color scheme at a default size suited to editing

#### Scenario: Selected color theme determines window style
- **WHEN** the user selects a light or dark named color theme
- **THEN** the main window and its chrome use the corresponding light or dark Adwaita style while Automatic follows the system style

#### Scenario: Minimum desktop size
- **WHEN** the window is resized to 1024×600
- **THEN** all controls remain reachable and the content area remains usable

#### Scenario: Narrow window layout
- **WHEN** the window is narrowed to a compact width
- **THEN** the sidebar collapses while remaining reachable from a header bar control and the content area stays usable

### Requirement: Sidebar notebook index
The sidebar MUST display the active notebook's pages as a nested navigation index matching the discovered page hierarchy. Every sidebar row MUST be an activatable page row with consistent page iconography and subpage indentation, including directory-backed implicit pages. Pages with subpages MUST expose an accessible collapse/expand control while leaf pages MUST NOT; branches default to expanded, preserve state across refreshes, and reveal the active page by expanding collapsed ancestors.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested pages and subpages is opened
- **THEN** the sidebar shows each page as a nested entry containing its subpages

#### Scenario: Folder-backed page appears once
- **WHEN** a notebook contains `Projects.md` and a `Projects/` folder with `Projects/Plan.md`
- **THEN** the sidebar shows one `Projects` row with `Plan` nested under it

#### Scenario: Implicit directory page is a normal row
- **WHEN** a notebook contains an `Archive/` folder without `Archive.md`
- **THEN** the sidebar shows `Archive` as an activatable page row with the same row treatment as other pages

#### Scenario: Pages with subpages collapse and expand
- **WHEN** the user activates the disclosure control on a page that has subpages
- **THEN** all descendant rows are hidden while collapsed, shown again when expanded, and the page row itself remains selectable and activatable for its own page

#### Scenario: Leaf pages have no disclosure control
- **WHEN** the sidebar displays a page with no subpages
- **THEN** that row shows no collapse/expand control and keeps its existing direct page-row treatment

#### Scenario: Active page reveals collapsed ancestors
- **WHEN** navigation opens a page nested under one or more collapsed ancestors
- **THEN** those ancestors expand so the active page and its row are visible and selected in the sidebar

#### Scenario: Expansion state survives sidebar refresh
- **WHEN** the sidebar rebuilds during navigation, saving, or other refreshes in the active notebook while page paths remain unchanged
- **THEN** collapsed and expanded branches retain their state and no notebook files are modified

#### Scenario: Sidebar disclosure controls are accessible
- **WHEN** sidebar disclosure controls are inspected with accessibility tools and operated with the keyboard
- **THEN** each control exposes an accessible name identifying its page and expanded/collapsed state, is operable with pointer and keyboard activation, and toggling it does not open or switch the page

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page and a New Page action on the empty-notebook page. The no-notebook page MUST use a color illustration, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no non-hidden folders or Markdown files
- **THEN** the content area shows a neutral symbolic placeholder page with a heading, page-creation guidance, and a New Page action that creates a page in the notebook root

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Notebook Settings…`, `Preferences`, and `About Cartapacio`. Journal items appear only while the `journal` plugin is active. The main menu MUST NOT contain a separate `New Folder…` item, and `Notebook Settings…` MUST be insensitive when no notebook is active.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Notebook Settings…`, `Preferences`, and `About Cartapacio`

#### Scenario: Journal menu items depend on the journal plugin
- **WHEN** the `journal` shell plugin is inactive
- **THEN** the primary menu omits `Today's Journal` and `Journal for Date…`, and enabling the plugin shows them again without restarting the application

#### Scenario: Notebook settings requires an active notebook
- **WHEN** no notebook is open
- **THEN** the `Notebook Settings…` menu item is insensitive and cannot open the dialog

#### Scenario: Notebook settings dialog opens
- **WHEN** a notebook is open and the user activates `Notebook Settings…`
- **THEN** a modal notebook settings dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: Preferences dialog opens
- **WHEN** the user activates `Preferences`
- **THEN** a modal capability preferences dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon

### Requirement: Sidebar navigation views
While the `journal` shell plugin is active and a notebook is open, the sidebar header MUST offer an accessible toggle between the page tree and the journal calendar view. The page tree remains the default view; closing the notebook or disabling the plugin returns the sidebar to the page tree.

#### Scenario: Sidebar starts on the page tree
- **WHEN** a notebook opens while the journal plugin is active
- **THEN** the sidebar shows the notebook page tree and exposes an unpressed journal view toggle in its header

#### Scenario: Toggle switches between page tree and calendar
- **WHEN** the user activates the sidebar journal view toggle and then activates it again
- **THEN** the sidebar first replaces the page tree with the journal calendar and then restores the page tree with its active page selection preserved

#### Scenario: Journal view is unavailable without the plugin or notebook
- **WHEN** no notebook is open or the journal plugin is inactive
- **THEN** the sidebar journal view toggle is not exposed, and if the calendar was displayed when the plugin became inactive the sidebar returns to the page tree without modifying note files

#### Scenario: Sidebar journal toggle is accessible
- **WHEN** the sidebar header controls are inspected with accessibility tools
- **THEN** the journal view toggle has an accessible name, a tooltip, an exposed pressed state, and is operable with keyboard and single pointer click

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
The application MUST remember the last opened notebook and restore its window size and maximized state on the next launch using local user state outside the notebook, MUST NOT attempt to restore window position, and MUST NOT create or modify notebook configuration files merely by opening a notebook or changing window size.

#### Scenario: Reopen last notebook on startup
- **WHEN** the application starts after a notebook was previously opened and that folder is readable
- **THEN** the application opens that notebook with the previous window size and maximized state

#### Scenario: Last notebook unavailable
- **WHEN** the remembered notebook folder is missing or unreadable at startup
- **THEN** the application shows the no-notebook placeholder page with a brief toast and does not write to the notebook folder

#### Scenario: State does not modify notebook folder
- **WHEN** the user opens an existing notebook and changes window size
- **THEN** no state files are created inside the notebook folder and no `cartapacio.toml` is created or modified

### Requirement: Page-first interface vocabulary
All user-facing shell labels, tooltips, accessible names, placeholder guidance, dialogs, error messages, and toasts that refer to notebook content MUST use page terminology rather than note or folder terminology. Notebook container selects may still refer to the notebook folder.

#### Scenario: Header actions use page vocabulary
- **WHEN** a notebook or page is open in the main window
- **THEN** the creation action is labelled `New Page`, its tooltip and accessible name are `New Page`, and the secondary page menu tooltip and accessible name are `Page Menu`

#### Scenario: Placeholders and guidance use page vocabulary
- **WHEN** the no-notebook placeholder, empty-notebook placeholder, About dialog, or Tasks placeholder is displayed
- **THEN** its guidance refers to pages rather than notes or folders

#### Scenario: Failure feedback uses page vocabulary
- **WHEN** opening, creating, writing, deleting, restoring, or navigating between pages fails
- **THEN** the toast or status message refers to the page rather than a note or folder
