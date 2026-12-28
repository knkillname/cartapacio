# Spec Delta

## MODIFIED Requirements

### Requirement: Tasks view toggle
The header bar MUST provide a Tasks toggle control with accessible name and tooltip `Tasks` that switches the content area between the Tasks view and note content only while the `tasks-explorer` shell plugin is enabled. The `tasks-explorer` plugin MUST be registered disabled by default, and its Notebook Settings override row MUST let users enable or disable the explorer immediately for the active notebook.

#### Scenario: Opening and closing the Tasks view
- **WHEN** the `tasks-explorer` plugin is enabled and the user activates the Tasks toggle once and then again
- **THEN** the content area shows the Tasks view first and then returns to the previous note content

#### Scenario: Tasks explorer is disabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `tasks-explorer` plugin resolves inactive and the Tasks toggle is hidden when a notebook is open

#### Scenario: Disabled plugin hides the Tasks explorer
- **WHEN** the `tasks-explorer` plugin is disabled for the active notebook in Notebook Settings
- **THEN** the header bar does not show the Tasks toggle, keyboard shortcuts cannot open the Tasks view, and note content or the placeholder remains available

#### Scenario: Disabling the plugin while viewing tasks
- **WHEN** the user disables the `tasks-explorer` plugin while the Tasks view is displayed
- **THEN** the shell leaves the Tasks view, restores the previous note content or placeholder, hides the Tasks toggle, and leaves note files unchanged

#### Scenario: Task syntax remains baseline Markdown
- **WHEN** the `tasks-explorer` plugin is disabled and a note contains `- [ ]` task items
- **THEN** Read view still renders task list checkboxes and the editor still shows raw Markdown task syntax
