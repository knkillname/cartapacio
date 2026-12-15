# Spec Delta

## MODIFIED Requirements

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `New Folder…`, `Today's Journal`, `Journal for Date…`, `Preferences`, and `About Cartapacio`. `New Folder…` MUST be insensitive when no notebook is open.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `New Folder…`, `Today's Journal`, `Journal for Date…`, `Preferences`, and `About Cartapacio`

#### Scenario: Preferences dialog opens
- **WHEN** the user activates `Preferences`
- **THEN** a modal capability preferences dialog opens with focus in the dialog and can be dismissed with Esc

#### Scenario: About dialog opens
- **WHEN** the user activates `About Cartapacio`
- **THEN** a modal About dialog for Cartapacio opens with the application name, version, and bundled application icon
