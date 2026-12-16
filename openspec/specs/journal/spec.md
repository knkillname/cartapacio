# journal Specification

## Purpose
Creates and opens daily journal notes organized by year and month inside the active notebook using HIG menu and dialog interaction.

## Requirements

### Requirement: Journal note location
Journal notes MUST be stored at `<folder>/YYYY/MM/YYYY-MM-DD.md` relative to the notebook root, where `<folder>` defaults to `Journal` and MAY be configured per notebook with `[journal] folder`, using zero-padded year, month, and day and creating missing folders when needed.

#### Scenario: Date maps to journal path
- **WHEN** no journal folder is configured and a journal note is created for 2026-12-14
- **THEN** the file is stored at `Journal/2026/12/2026-12-14.md` and any missing folders on that path exist

#### Scenario: Date maps to configured journal path
- **WHEN** `cartapacio.toml` sets `[journal] folder = "Diario"` and a journal note is created for 2026-12-14
- **THEN** the file is stored at `Diario/2026/12/2026-12-14.md` and any missing folders on that path exist

#### Scenario: Invalid or ignored journal folder uses default
- **WHEN** `[journal] folder` is invalid or points inside an ignored folder
- **THEN** a brief toast is shown and the journal note is stored under the default `Journal` folder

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
Journal notes MUST appear as normal notes in the sidebar under their configured journal folder (or `Journal` by default), year, and month sections and use the existing Read/Edit page views, autosave, and note actions.

#### Scenario: Journal note appears in the sidebar
- **WHEN** a journal note is created
- **THEN** the sidebar shows it nested under its journal folder, year section, and month section, and it can be read, edited, and autosaved like any other note

#### Scenario: Configured journal folder appears in the sidebar
- **WHEN** the configured journal folder is `Diario` and a journal note exists for 2026-12-14
- **THEN** the sidebar shows it nested under `Diario`, the year section, and the month section

### Requirement: Journal failures keep current state intact
If a journal note cannot be created or read, the application MUST show a brief toast error and keep the current note open and the notebook otherwise unchanged.

#### Scenario: Journal note cannot be created
- **WHEN** the journal location cannot be written while opening a missing date
- **THEN** a short toast error is shown, no journal note file is left created, and the previously open note stays open

### Requirement: Accessible journal actions
The journal menu items and date dialog controls MUST expose accessible names and be operable by keyboard and single pointer click.

#### Scenario: Journal controls are accessible
- **WHEN** the primary menu, date dialog, and calendar are inspected with accessibility tools
- **THEN** each control has an accessible name and can be reached and activated with the keyboard
