# Spec Delta

## MODIFIED Requirements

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

### Requirement: Access keys for labelled controls
Labelled controls and menu items MUST provide GNOME-style access keys with unique mnemonics within each window or dialog. Mnemonics MUST be shown with underlined labels or linked to the labelled input, and explicit accessible names MUST remain free of mnemonic markers.

#### Scenario: Menus expose access keys
- **WHEN** the primary, page, or context menu is opened with the keyboard
- **THEN** every menu item exposes a unique access key and activating it by `Alt` plus the mnemonic performs the action

#### Scenario: Dialog and preference controls expose access keys
- **WHEN** Preferences, Notebook Settings, Properties, or a page action dialog is open
- **THEN** labelled buttons, switches, dropdowns, and fields expose unique access keys and focusing the mnemonic moves keyboard focus to the corresponding control

#### Scenario: Accessible names omit mnemonic markers
- **WHEN** controls with access keys are inspected with accessibility tools
- **THEN** their accessible names contain the visible label without underscore or mnemonic markers

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page and a New Page action on the empty-notebook page. The no-notebook page MUST use the bundled color illustration asset, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no discovered pages, even if unmanaged files or asset-only folders exist
- **THEN** the content area shows a neutral symbolic placeholder page with a heading, page-creation guidance, and a New Page action that creates a page in the notebook root
