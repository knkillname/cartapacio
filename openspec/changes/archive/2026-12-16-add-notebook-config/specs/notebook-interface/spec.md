# Spec Delta

## MODIFIED Requirements

### Requirement: Primary menu
The application MUST place a primary menu button using the standard menu icon above the sidebar list, with the accessible name and tooltip `Main Menu`, containing `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Notebook Settings…`, `Preferences`, and `About Cartapacio`. The main menu MUST NOT contain a separate `New Folder…` item, and `Notebook Settings…` MUST be insensitive when no notebook is active.

#### Scenario: Main menu placement and items
- **WHEN** the main window is displayed
- **THEN** the primary menu button appears above the sidebar list with the accessible name and tooltip `Main Menu`, and its menu contains `Open Notebook…`, `New Notebook…`, `Today's Journal`, `Journal for Date…`, `Notebook Settings…`, `Preferences`, and `About Cartapacio`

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
