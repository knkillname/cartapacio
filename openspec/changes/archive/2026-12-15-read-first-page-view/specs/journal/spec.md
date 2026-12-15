# Spec Delta

## MODIFIED Requirements

### Requirement: Open today's journal note
The application MUST provide a `Today's Journal` action in the primary menu above the sidebar list with `Ctrl+J`, opening an existing note for today's local date in Read view unchanged or creating a new one with the date as title and managed front matter and opening it in Edit view.

#### Scenario: Existing journal note opens
- **WHEN** the user activates `Today's Journal` or presses `Ctrl+J` and today's journal note already exists
- **THEN** that note opens in Read view with its existing content unchanged

#### Scenario: Missing journal note is created
- **WHEN** the user activates `Today's Journal` or presses `Ctrl+J` and today's journal note does not exist
- **THEN** the note is created at the journal path with the date as its title and valid `title`, `created`, and `updated` front matter, and opens in Edit view

### Requirement: Open journal for a chosen date
The application MUST provide a `Journal for Date…` action opening a modal HIG action dialog with a keyboard-accessible calendar, Cancel before the affirmative `Open` button, initial focus on the calendar, Esc cancelling, and Return opening the selected date with the same path, title, metadata, and Read/Edit opening rules.

#### Scenario: Create entry for a picked date
- **WHEN** the user opens the date dialog, chooses 2025-01-05, and confirms `Open` when that entry does not exist
- **THEN** `Journal/2025/01/2025-01-05.md` is created with title `2025-01-05` and opens in Edit view

#### Scenario: Open existing entry for a picked date
- **WHEN** the user chooses a date whose journal note already exists and confirms `Open`
- **THEN** the existing note opens unchanged in Read view without creating a duplicate file

#### Scenario: Date dialog keyboard behavior
- **WHEN** the date dialog is open and the user presses Esc or Return
- **THEN** Esc closes the dialog without creating or opening a note, Return opens the selected date, and initial focus starts on the calendar

### Requirement: Journal notes integrate with the notebook
Journal notes MUST appear as normal notes in the sidebar under their `Journal` year and month sections and use the existing Read/Edit page views, autosave, and note actions.

#### Scenario: Journal note appears in the sidebar
- **WHEN** a journal note is created or opened
- **THEN** the sidebar shows it nested under `Journal`, the year section, and the month section, and it can be read, edited, and autosaved like any other note
