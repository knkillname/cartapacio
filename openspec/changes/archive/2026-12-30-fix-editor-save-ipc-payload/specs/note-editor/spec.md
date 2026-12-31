# Spec Delta

## MODIFIED Requirements

### Requirement: Read and edit mode controls
The header bar MUST show a visible labelled mode button: pencil icon plus `Edit` in Read view and check icon plus `Done` in Edit view. The button MUST have header-capitalized tooltips and accessible names, and `Ctrl+E` MUST toggle between Read and Edit without discarding editor content. Suggested and destructive action buttons MUST keep their semantic background surfaces on hover.

#### Scenario: Read header shows Edit
- **WHEN** a page is shown in Read view with no error or tasks page active
- **THEN** the header bar shows a visible `Edit` button with tooltip `Edit Markdown` and accessible name `Edit Page`, and activating it opens Edit view with the current page content preserved

#### Scenario: Edit header shows Done
- **WHEN** a page is shown in Edit view
- **THEN** the header bar shows a visible `Done` button with tooltip `Finish Editing` and accessible name `Done Editing`

#### Scenario: Ctrl+E toggles mode
- **WHEN** the user presses `Ctrl+E` in Read view
- **THEN** Edit view opens with the current content preserved; when pressed in Edit view it follows the same flush-and-return behavior as Done

#### Scenario: Suggested and destructive actions keep their surface on hover
- **WHEN** the user hovers a suggested or destructive action button such as Done
- **THEN** its background stays tinted with its accent or danger color instead of reverting to the neutral grey button surface

### Requirement: Explicit save with Done or Ctrl+S
The application MUST save modifications to any page only when the user changes its title or body and then activates Done, presses `Ctrl+S`, or leaves the page, notebook, or window; leaving is equivalent to Done. There MUST be no debounce autosave, and saving MUST refresh `updated` while preserving metadata and handling failures with the persistent Retry banner. In the packaged desktop app, saving a loaded page MUST cross the Electron IPC boundary without a payload cloning error.

#### Scenario: Editing does not autosave while staying in Edit
- **WHEN** the user modifies the title or body and pauses in Edit view
- **THEN** the file is not written until Done, `Ctrl+S`, or leaving the page or window

#### Scenario: Done saves and returns to Read
- **WHEN** the user modifies a page in Edit view and activates Done
- **THEN** the modified title and body are written, and the page switches to Read view

#### Scenario: Ctrl+S saves without leaving Edit
- **WHEN** the user modifies a page in Edit view and presses `Ctrl+S`
- **THEN** the pending changes are written immediately and Edit view remains open

#### Scenario: Leaving with changes saves like Done
- **WHEN** the user modifies a page in Edit view and opens another page, closes the window, or quits without pressing Done or `Ctrl+S`
- **THEN** the pending changes are saved as if Done had been activated before leaving

#### Scenario: No explicit Save control
- **WHEN** a page is open in the editor
- **THEN** the header bar does not show a Save button and no successful-save toast is displayed

#### Scenario: Loaded page saves through the desktop IPC bridge
- **WHEN** the user modifies an existing loaded page in Edit view and presses Ctrl+S, activates Done, or closes the window in the packaged desktop app
- **THEN** the changes are written to disk without a save or payload cloning error, Ctrl+S stays in Edit view, and Done or closing the window proceeds after saving
