# Spec Delta

## MODIFIED Requirements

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
All user-facing shell labels, tooltips, accessible names, placeholder guidance, dialogs (including About), error messages, and toasts that refer to notebook content MUST use page terminology rather than note or folder terminology. Notebook container selects may still refer to the notebook folder.

#### Scenario: Header actions use page vocabulary
- **WHEN** a notebook or page is open in the main window
- **THEN** the creation action is labelled `New Page`, its tooltip and accessible name are `New Page`, and the secondary page menu tooltip and accessible name are `Page Menu`

#### Scenario: Placeholders and guidance use page vocabulary
- **WHEN** the no-notebook placeholder, empty-notebook placeholder, About dialog, or Tasks placeholder is displayed
- **THEN** its guidance refers to pages rather than notes or folders

#### Scenario: Failure feedback uses page vocabulary
- **WHEN** opening, creating, writing, deleting, restoring, or navigating between pages fails
- **THEN** the toast or status message refers to the page rather than a note or folder
