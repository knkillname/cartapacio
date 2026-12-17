# Spec Delta

## MODIFIED Requirements

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `Today’s Journal`, `Journal for Date…`, `Notebook Settings`, `Preferences`, and `About Cartapacio`. Journal items appear only while the `journal` plugin is active. The main menu MUST NOT contain a separate `New Folder…` item, and `Notebook Settings` MUST be insensitive when no notebook is active.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `Today’s Journal`, `Journal for Date…`, `Notebook Settings`, `Preferences`, and `About Cartapacio`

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
- **THEN** a modal capability preferences dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon

## ADDED Requirements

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
Labelled controls and menu items MUST provide GNOME access keys with unique mnemonics within each window or dialog. Mnemonics MUST be shown with underlined labels or linked to the labelled input, and explicit accessible names MUST remain free of mnemonic markers.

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
User-facing interface text MUST follow GNOME writing style: header capitalization for headings, buttons, switches, menu items, and tooltips; sentence capitalization for explanatory text and field labels; typographic apostrophes (`’`) and ellipses (`…`); no trailing periods on headings, descriptions, or single-sentence messages; and no ellipsis on settings labels such as `Notebook Settings`.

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
The content header bar MUST keep a small, context-relevant set of controls: it MUST NOT duplicate the Open Notebook action already in the primary menu, MUST hide New Page when no notebook is open, and MUST group remaining navigation, creation, page, view, and mode controls with hidden-when-empty `spacer` separators while preserving contextual visibility and tooltips.

#### Scenario: No notebook opens with a minimal header
- **WHEN** no notebook is open
- **THEN** the content header omits Open Notebook and New Page while the placeholder still offers Open Notebook… and New Notebook…

#### Scenario: Open notebook shows contextual controls only
- **WHEN** a notebook is open and a page is in Read view with history, headings, and the Tasks plugin enabled
- **THEN** the header shows Back/Forward, New Page, Page Menu, Tasks, Table of Contents, and Edit without duplicating Open Notebook, and hides controls unavailable in the current context

#### Scenario: Header groups are visually separated
- **WHEN** the header controls are inspected
- **THEN** spacer separators group navigation, creation, page actions, view toggles, and mode controls without leaving orphan separators when a group is hidden
