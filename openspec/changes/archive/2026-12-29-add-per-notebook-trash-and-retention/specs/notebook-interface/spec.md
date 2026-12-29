## MODIFIED Requirements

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
