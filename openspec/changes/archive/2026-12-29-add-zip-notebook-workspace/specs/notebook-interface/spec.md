## MODIFIED Requirements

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

### Requirement: Non-disruptive open feedback
When opening or scanning a notebook fails, the application MUST show a brief toast error message and keep the current notebook or placeholder state intact without opening a modal dialog.

#### Scenario: Failed notebook open
- **WHEN** the user chooses a folder or `.zip` notebook that cannot be loaded as a notebook
- **THEN** a short toast error message appears and the previous notebook or placeholder page remains unchanged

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

## ADDED Requirements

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
