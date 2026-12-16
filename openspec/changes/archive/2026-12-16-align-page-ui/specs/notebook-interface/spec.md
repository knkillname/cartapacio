# Spec Delta

## MODIFIED Requirements

### Requirement: Placeholder pages
The application MUST show a placeholder page with a heading and short guidance description when no notebook is open and when the active notebook has no pages, with Open Notebook… and New Notebook… actions on the no-notebook page and a New Page action on the empty-notebook page. The no-notebook page MUST use a color illustration, and the empty-notebook page MUST use a neutral symbolic placeholder.

#### Scenario: No notebook open
- **WHEN** the application starts without an open notebook
- **THEN** the content area shows an illustration placeholder page with a heading, guidance, and Open Notebook… and New Notebook… actions

#### Scenario: Notebook without notes
- **WHEN** the open notebook contains no non-hidden folders or Markdown files
- **THEN** the content area shows a neutral symbolic placeholder page with a heading, page-creation guidance, and a New Page action that creates a page in the notebook root

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Preferences`, and `About Cartapacio`. The main menu MUST NOT contain a separate `New Folder…` item.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Preferences`, and `About Cartapacio`

#### Scenario: Preferences dialog opens
- **WHEN** the user activates `Preferences`
- **THEN** a modal capability preferences dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon

## ADDED Requirements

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
