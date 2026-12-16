# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
