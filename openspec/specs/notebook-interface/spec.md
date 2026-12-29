# notebook-interface Specification

## Purpose
Defines the GNOME HIG-compliant application shell, sidebar notebook index, primary menu, placeholder pages, keyboard and accessibility behavior, and non-disruptive feedback.

## Requirements

### Requirement: GNOME HIG main window
The application MUST present the notebook workspace in a resizable Electron window with an Adwaita-inspired Vue header bar, sidebar navigation area, and content area that follow GNOME Human Interface Guidelines, use the active light or dark palette determined by Automatic or the selected color theme, default to a size suited to editing, and remain usable at 1024×600.

#### Scenario: Standard window layout
- **WHEN** the application starts in a graphical session
- **THEN** a resizable window shows a header bar, a sidebar navigation area, and a content area styled for the active light or dark color scheme at a default size suited to editing

#### Scenario: Selected color theme determines window style
- **WHEN** the user selects a light or dark named color theme
- **THEN** the application chrome and Read view use the corresponding light or dark palette while Automatic follows the system appearance

#### Scenario: Minimum desktop size
- **WHEN** the window is resized to 1024×600
- **THEN** all controls remain reachable and the content area remains usable

#### Scenario: Narrow window layout
- **WHEN** the window is narrowed to a compact width
- **THEN** the sidebar collapses while remaining reachable from a header bar control and the content area stays usable

### Requirement: Sidebar notebook index
The sidebar MUST display active notebook pages as a nested index matching the discovered hierarchy, including pending pages backed by directories with pages and excluding asset-only folders and unmanaged files. Every sidebar row MUST be an activatable page row with consistent iconography and indentation. Pages with subpages MUST expose an accessible collapse/expand control; branches default expanded, preserve state across refreshes, and reveal the active page.

#### Scenario: Nested sections appear in the sidebar
- **WHEN** a notebook with nested pages and subpages is opened
- **THEN** the sidebar shows each page as a nested entry containing its subpages

#### Scenario: Folder-backed page appears once
- **WHEN** a notebook contains marker-valid `Projects.md` and a `Projects/` folder with marker-valid `Projects/Plan.md`
- **THEN** the sidebar shows one `Projects` row with `Plan` nested under it

#### Scenario: Implicit directory page is a normal row
- **WHEN** a notebook contains `Journal/2026/12/2026-12-17.md` with intermediate directories lacking sibling `.md` files while asset-only folders exist elsewhere
- **THEN** the sidebar shows `Journal`, `2026`, and `12` as activatable pending page rows with the same row treatment as other pages and omits asset-only folders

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
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page and a New Page action on the empty-notebook page. The no-notebook page MUST use the bundled color illustration asset, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no discovered pages, even if unmanaged files or asset-only folders exist
- **THEN** the content area shows a neutral symbolic placeholder page with a heading, page-creation guidance, and a New Page action that creates a page in the notebook root

### Requirement: Primary menu
The primary menu button MUST sit above the sidebar list with the standard menu icon, accessible name and tooltip `Main Menu`, and items for opening, creating, recent notebooks, notebook settings, preferences, and about. `Trash` appears only while a notebook and its `trash` plugin are active; journal items follow the `journal` plugin. The menu MUST NOT contain `New Folder…`, an inline recent list, or a nested submenu, and `Notebook Settings` MUST be insensitive without an active notebook.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed with an active notebook and active default journal and trash plugins
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `Recent Notebooks…`, `Trash`, `Today’s Journal`, `Journal for Date…`, `Notebook Settings`, `Preferences`, and `About Cartapacio`

#### Scenario: Trash menu item depends on notebook and plugin
- **WHEN** no notebook is open, or the active notebook has the `trash` plugin inactive
- **THEN** the primary menu omits `Trash`; enabling the plugin for an open notebook shows it again without restarting the application

#### Scenario: Journal menu items depend on the journal plugin
- **WHEN** the `journal` shell plugin is inactive
- **THEN** the primary menu omits `Today’s Journal` and `Journal for Date…`, and enabling the plugin shows them again without restarting the application

#### Scenario: Notebook settings requires an active notebook
- **WHEN** no notebook is open
- **THEN** the `Notebook Settings` menu item is insensitive and cannot open the dialog

#### Scenario: Notebook settings dialog opens
- **WHEN** a notebook is open and the user activates `Notebook Settings`
- **THEN** a modal notebook settings dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: Preferences dialog opens
- **WHEN** the user activates `Preferences`
- **THEN** a modal preferences dialog showing the app-wide Color Theme and global shell plugin switches opens with focus in the dialog and can be dismissed with Esc

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon

### Requirement: Standard quit shortcut
Pressing `Ctrl+Q` MUST quit the application through the normal window-close path so pending page changes are flushed and application state is saved before exit. If flushing fails, the window MUST remain open with the existing save-failure feedback.

#### Scenario: Ctrl+Q quits cleanly
- **WHEN** the user presses `Ctrl+Q` in the main window
- **THEN** the main window closes, the process exits cleanly, and the current state is saved

#### Scenario: Ctrl+Q flushes pending edits
- **WHEN** the user has unsaved body or title changes and presses `Ctrl+Q`
- **THEN** pending changes are saved before the window closes and no edits are lost

#### Scenario: Failed flush keeps the window open
- **WHEN** saving pending changes fails during `Ctrl+Q`
- **THEN** the window stays open with the save-failure banner and Retry action and the application does not exit

#### Scenario: Ctrl+Q works from any primary focus
- **WHEN** the Read view, editor, title field, or a header control has keyboard focus and the user presses `Ctrl+Q`
- **THEN** the same quit behavior runs without requiring focus to leave the current control

### Requirement: Standard close shortcut
Pressing `Ctrl+W` MUST close the current primary window through the normal window-close path so pending page changes are flushed and application state is saved before exit. If flushing fails, the window MUST remain open with the existing save-failure feedback.

#### Scenario: Ctrl+W closes cleanly
- **WHEN** the user presses `Ctrl+W` in the main window
- **THEN** the window closes, the process exits when no windows remain, and the current state is saved

#### Scenario: Ctrl+W flushes pending edits
- **WHEN** the user has unsaved body or title changes and presses `Ctrl+W`
- **THEN** pending changes are saved before the window closes and no edits are lost

#### Scenario: Failed flush keeps the window open
- **WHEN** saving pending changes fails during `Ctrl+W`
- **THEN** the window stays open with the save-failure banner and Retry action

### Requirement: Properties keyboard shortcut
Pressing `Alt+Return` while a page is open in Read or Edit view MUST open the Properties dialog for that open page with the same target and behavior as the Page Menu. In the Tasks view or when no page is open it MUST have no effect.

#### Scenario: Properties opens from Read view
- **WHEN** a page is open in Read view and the user presses `Alt+Return`
- **THEN** the Properties dialog for that page opens with focus on the first control

#### Scenario: Properties opens from Edit view
- **WHEN** a page is open in Edit view and the user presses `Alt+Return`
- **THEN** pending edits are preserved and the Properties dialog for that page opens

#### Scenario: Properties shortcut is inactive without a page or in Tasks
- **WHEN** no page is open or the Tasks view is showing and the user presses `Alt+Return`
- **THEN** no Properties dialog opens and page state does not change

### Requirement: Access keys for labelled controls
Labelled controls and menu items MUST provide GNOME-style access keys with unique mnemonics within each window or dialog. Mnemonics MUST be shown with underlined labels or linked to the labelled input, activating a menu mnemonic MUST perform the action, focusing a dialog mnemonic MUST move focus to its control, and explicit accessible names MUST remain free of mnemonic markers.

#### Scenario: Menus expose access keys
- **WHEN** the primary, page, or context menu is opened with the keyboard
- **THEN** every menu item exposes a unique access key and activating it by `Alt` plus the mnemonic performs the action

#### Scenario: Dialog and preference controls expose access keys
- **WHEN** Preferences, Notebook Settings, Properties, or a page action dialog is open
- **THEN** labelled buttons, switches, dropdowns, and fields expose unique access keys and focusing the mnemonic moves keyboard focus to the corresponding control

#### Scenario: Accessible names omit mnemonic markers
- **WHEN** controls with access keys are inspected with accessibility tools
- **THEN** their accessible names contain the visible label without underscore or mnemonic markers

### Requirement: HIG interface text conventions
User-facing interface text MUST follow GNOME writing style: header capitalization for headings, buttons, switches, menu items, and tooltips; sentence capitalization for explanatory text and field labels; typographic apostrophes (`’`) and ellipses (`…`); no trailing periods on single-sentence headings, descriptions, placeholders, banners, toasts, or dialog messages unless the text contains multiple sentences; and no ellipsis on settings labels such as `Notebook Settings`.

#### Scenario: Typographic punctuation and labels
- **WHEN** the primary menu and user-facing messages are inspected
- **THEN** the journal action reads `Today’s Journal`, apostrophe-bearing messages use `’`, and ellipses use `…`

#### Scenario: Ellipses only signal further input
- **WHEN** menu and action labels are inspected
- **THEN** `Rename…`, `Move…`, `Open Notebook…`, `New Notebook…`, `Journal for Date…`, `Choose…`, and `Add…` keep their ellipses, while `Notebook Settings` and `Properties` omit them

#### Scenario: Single-sentence text omits trailing periods
- **WHEN** headings, toast titles, banner titles, placeholder descriptions, or single-sentence dialog messages are inspected
- **THEN** they do not end with a period unless the text contains multiple sentences

### Requirement: Contextual header bar controls
The content header MUST apply one visibility policy grouped by hidden-when-empty `spacer` separators: notebook-global controls (Back/Forward, New Page, Search) appear in Read, Resources, and Tasks; page-scoped controls (Page Menu, Resources, Edit) appear on Read and Resources page surfaces; Contents appears only in Read with headings; Tasks appears in Read or active Tasks; Edit shows only Done while shortcuts remain available.

#### Scenario: No notebook opens with a minimal header
- **WHEN** no notebook is open
- **THEN** the content header omits Open Notebook and New Page while the placeholder still offers Open Notebook… and New Notebook…

#### Scenario: Open notebook shows contextual controls only
- **WHEN** a notebook is open and a page is in Read view with history, headings, and the Tasks plugin enabled
- **THEN** the header shows Back/Forward, New Page, Page Menu, Tasks, Resources, Table of Contents, and Edit without duplicating Open Notebook, and hides controls unavailable in the current context

#### Scenario: Resources and Tasks follow the same visibility rule
- **WHEN** the user switches from Read to Resources or Tasks
- **THEN** Resources hides Tasks and Contents while keeping global controls, Page Menu, Resources, and Edit, and Tasks hides Page Menu, Contents, Resources, and Edit while keeping global controls and the active Tasks toggle

#### Scenario: Edit view shows only Done
- **WHEN** a page is shown in Edit view
- **THEN** the content header hides navigation, creation, page menu, view toggles, and search, showing only the Done mode button without orphan separators while keyboard shortcuts such as `Ctrl+S`, `Ctrl+W`, and `Ctrl+F` remain available

#### Scenario: Header groups are visually separated
- **WHEN** the header controls are inspected
- **THEN** spacer separators group navigation, creation, page actions, view toggles, and mode controls without leaving orphan separators when a group is hidden

### Requirement: On-demand header location entry
The content header MUST show the normal page title by default without persistent breadcrumb or address-bar chrome. Clicking the title or pressing `Ctrl+L` MUST replace the title with a location entry for the active notebook, offering accent- and case-tolerant autocomplete over page titles and paths; `Return` opens the selected or resolved page through normal navigation and flush behavior, and `Esc` restores the title without changing the page.

#### Scenario: Default header uses no persistent location bar
- **WHEN** a notebook page is open
- **THEN** the content header shows the normal window title and no persistent breadcrumb or address bar consumes title-bar space

#### Scenario: Clicking the title or Ctrl+L opens the address entry
- **WHEN** the user clicks the content header title or presses `Ctrl+L` while a notebook is open
- **THEN** the title area switches to an editable location entry prefilled with the current notebook-relative page path and focused with suggestions available

#### Scenario: Autocomplete navigates between pages
- **WHEN** the user types part of a page title or path in the location entry and selects a suggestion or presses `Return`
- **THEN** suggestions filter by title/path with case and accent tolerance, and confirming opens the existing page in Read view or pending page as an Edit draft through normal navigation, history, sidebar selection, and pending-edit flush behavior

#### Scenario: Escape cancels location entry
- **WHEN** the user presses `Esc` while the location entry is active
- **THEN** the entry closes, the normal page title returns, and the open page is unchanged

#### Scenario: Location entry requires a notebook
- **WHEN** no notebook is open
- **THEN** clicking the title or pressing `Ctrl+L` does not open a location entry

### Requirement: Optional default-off breadcrumbs plugin
The shell MUST register a `breadcrumbs` plugin with `default_enabled` set to `false` and global scope. When the plugin is disabled or outside a page surface, no breadcrumb bar MUST be shown and the content header MUST keep its normal title and on-demand location entry.

#### Scenario: Breadcrumbs are registered disabled by default
- **WHEN** the application starts with default preferences
- **THEN** the `breadcrumbs` plugin is available but inactive with global scope, no breadcrumb bar is visible, and the content header shows the normal page title without extra chrome

#### Scenario: Disabling plugin or leaving a page surface hides the bar
- **WHEN** the user disables the global Breadcrumbs plugin in Preferences or leaves Read or Resources view for Edit or Tasks
- **THEN** the breadcrumb bar is hidden in every notebook without reserving vertical space and the content header keeps its normal title

### Requirement: Dedicated breadcrumb hierarchy bar
When the global breadcrumbs plugin is enabled and a page surface is open, a dedicated bar beneath the content header MUST show a clickable hierarchy trail from ancestor pages to the current page. Ancestor activation MUST use normal page navigation, the current page MUST appear as a non-link label, and the header title and location entry MUST remain unchanged.

#### Scenario: Enabling the plugin shows a dedicated page hierarchy bar
- **WHEN** the user enables the global Breadcrumbs plugin in Preferences and opens a nested page in Read or Resources view in any notebook
- **THEN** a dedicated breadcrumb bar appears directly beneath the content header with ancestor breadcrumb buttons followed by the current page label, the last crumb is not a navigation button, and the content header keeps its normal title

#### Scenario: Ancestor breadcrumb navigates normally
- **WHEN** the user activates an ancestor breadcrumb for an existing or pending page
- **THEN** pending edits flush and the ancestor opens through normal navigation, history, and sidebar selection, with pending pages opening as Edit drafts without creating files

#### Scenario: Location entry remains independent of breadcrumbs
- **WHEN** the user clicks the header title or presses `Ctrl+L` while the breadcrumb bar is shown
- **THEN** the location entry replaces only the header title area while the breadcrumb bar remains visible and unchanged, and on Escape the normal title returns without changing the page or breadcrumbs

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
The Open Notebook action MUST support `Ctrl+O`, open a chooser that accepts folders and `.zip` notebook files, and all primary window controls MUST have accessible names, header bar controls MUST have tooltips, and every action MUST be operable using only the keyboard.

#### Scenario: Open shortcut works
- **WHEN** the user presses `Ctrl+O`
- **THEN** the notebook chooser opens and allows selecting either a notebook folder or a `.zip` notebook file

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
- **WHEN** the user chooses a folder or `.zip` notebook that cannot be loaded as a notebook
- **THEN** a short toast error message appears and the previous notebook or placeholder page remains unchanged

### Requirement: Restore last notebook and window size
The application MUST remember the last opened notebook and restore its window size and maximized state on the next launch using local user state outside the notebook, MUST NOT attempt to restore window position, and MUST NOT create or modify notebook configuration files merely by opening a notebook or changing window size. If the remembered notebook is missing or unreadable, the application MUST show a brief localized toast and leave the notebook folder untouched.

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
All user-facing shell labels, tooltips, accessible names, placeholder guidance, dialogs (including About), error messages, and toasts that refer to notebook content MUST use page terminology rather than note or folder terminology. Notebook container selectors may refer to the notebook folder or `.zip` archive file.

#### Scenario: Header actions use page vocabulary
- **WHEN** a notebook or page is open in the main window
- **THEN** the creation action is labelled `New Page`, its tooltip and accessible name are `New Page`, and the secondary page menu tooltip and accessible name are `Page Menu`

#### Scenario: Placeholders and guidance use page vocabulary
- **WHEN** the no-notebook placeholder, empty-notebook placeholder, About dialog, or Tasks placeholder is displayed
- **THEN** its guidance refers to pages rather than notes or folders

#### Scenario: Failure feedback uses page vocabulary
- **WHEN** opening, creating, writing, deleting, restoring, or navigating between pages fails
- **THEN** the toast or status message refers to the page rather than a note or folder

### Requirement: Recent notebooks picker
App-wide state MUST retain a bounded ordered list of recently opened notebook workspaces (folders or `.zip` archives) outside notebooks, and the primary menu MUST expose one `Recent Notebooks…` action that deliberately opens a parented modal picker dialog using a HIG boxed list of recent notebooks newest first; selecting a row MUST open that notebook, missing or invalid entries MUST be skipped safely and pruned, and the primary menu MUST NOT contain a long inline recent list or nested submenu.

#### Scenario: Primary menu exposes one recent picker action
- **WHEN** the user opens the primary menu after opening multiple notebooks
- **THEN** the menu shows one `Recent Notebooks…` item instead of an inline list or submenu, keeping the menu within HIG menu size limits

#### Scenario: Picker lists recent notebooks newest first
- **WHEN** the user activates `Recent Notebooks…`
- **THEN** a parented modal picker opens with a boxed list of recent notebook rows showing notebook names and paths, newest first, with initial focus and `Esc`/close support

#### Scenario: Selecting a recent row opens the notebook
- **WHEN** the user activates a valid recent notebook row for a folder or `.zip` archive
- **THEN** the picker closes and that notebook opens through the normal notebook-open path

#### Scenario: Missing recent notebook is handled safely
- **WHEN** a recently opened notebook folder or `.zip` archive was moved or deleted and appears in the picker
- **THEN** the unavailable entry is skipped or pruned and selecting it reports a brief toast without clearing the current notebook or crashing

#### Scenario: Recent list is bounded and persisted
- **WHEN** more than the bounded number of notebooks are opened and the application restarts
- **THEN** only the most recent bounded entries are retained and they remain available outside notebook folders and archives

### Requirement: Restore last opened page per notebook
App-wide state MUST remember the last opened page for each notebook and restore it when that notebook becomes active if it still exists and is not hidden, ignored, or missing; otherwise the configured initial-page flow MUST run.

#### Scenario: Reopening a notebook restores the last page
- **WHEN** the user closes Cartapacio while viewing a valid page and later reopens that notebook
- **THEN** that page opens in the appropriate read or draft mode and is selected in the sidebar

#### Scenario: Missing or ignored last page falls back to initial page
- **WHEN** the previously open page was deleted, renamed, or placed inside an ignored folder before the notebook is reopened
- **THEN** the application falls back to the configured initial page flow without creating or overwriting unintended files

#### Scenario: Version-1 state migrates without losing settings
- **WHEN** the application loads an existing version-1 `state.conf`
- **THEN** last notebook, window geometry, maximized state, and Contents visibility are preserved while recent-notebook and last-page state starts cleanly

### Requirement: Restore last archive notebook and window size
The application MUST remember a last opened `.zip` notebook path outside the archive and restore it with the previous window size and maximized state on next launch, without restoring window position or creating or modifying archive entries merely by opening or resizing.

#### Scenario: Reopen last archive on startup
- **WHEN** the application starts after a `.zip` notebook was previously opened and the archive is readable
- **THEN** the application opens that archive notebook with the previous window size and maximized state

#### Scenario: Last archive unavailable
- **WHEN** the remembered `.zip` notebook is missing or unreadable at startup
- **THEN** the application shows the no-notebook placeholder page with a brief toast and does not modify the archive

#### Scenario: Opening and resizing does not write into the archive
- **WHEN** the user opens an existing `.zip` notebook and changes window size
- **THEN** no state files, cache files, or `cartapacio.toml` entries are created or modified inside the archive merely by opening it or resizing the window
