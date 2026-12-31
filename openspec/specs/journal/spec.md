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
While the `journal` shell plugin is active, the application MUST provide a `Today’s Journal` action in the primary menu above the sidebar list with `Ctrl+J`, opening an existing note for today's local date in Read view unchanged or creating a new one with the date derived from the filename as its title, managed timestamps, and no YAML `title`, and opening it in Edit view.

#### Scenario: Existing journal note opens
- **WHEN** the user activates `Today’s Journal` or presses `Ctrl+J` and today's journal note already exists
- **THEN** that note opens in Read view with its existing content unchanged

#### Scenario: Missing journal note is created
- **WHEN** the user activates `Today’s Journal` or presses `Ctrl+J` and today's journal note does not exist
- **THEN** the note is created at the journal path with the date as its filename-derived title, valid `created` and `updated` front matter without `title`, and opens in Edit view

### Requirement: Open journal for a chosen date
While the `journal` shell plugin is active, the application MUST provide a `Journal for Date…` action opening a modal HIG action dialog with a keyboard-accessible calendar, Cancel before the affirmative `Open` button, initial focus on the calendar, Esc cancelling, and Return opening the selected date with the same path, title, metadata, and Read/Edit opening rules.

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
If a journal note cannot be created or read from a menu action, date dialog, or sidebar calendar, the application MUST show a brief toast error and keep the current note open and the notebook otherwise unchanged.

#### Scenario: Journal note cannot be created
- **WHEN** the journal location cannot be written while opening a missing date
- **THEN** a short toast error is shown, no journal note file is left created, and the previously open note stays open

#### Scenario: Calendar day entry cannot be created
- **WHEN** the journal location cannot be written while selecting a missing day in the sidebar calendar
- **THEN** a short toast error is shown, no journal note file is left created, the day remains unmarked, and the previously open note stays open

### Requirement: Accessible journal actions
The journal menu items, date dialog controls, and sidebar journal view toggle, month navigation, and day controls MUST expose accessible names, indicate entry status without relying on color alone, and be operable by keyboard and single pointer click.

#### Scenario: Journal controls are accessible
- **WHEN** the primary menu, date dialog, and sidebar journal view are inspected with accessibility tools
- **THEN** each control has an accessible name and can be reached and activated with the keyboard

#### Scenario: Calendar day entry status is exposed
- **WHEN** a day with an entry and a day without an entry appear in the sidebar calendar
- **THEN** their day controls expose distinct accessible names or descriptions for entry status and use a non-color marker, not color alone

### Requirement: Journal calendar sidebar view
While the `journal` shell plugin is active and a notebook is open, the sidebar MUST offer a calendar view as an alternative to the page tree, switched from a sidebar header toggle, showing a month calendar with previous and next month navigation and opening or creating an entry for the selected day.

#### Scenario: Calendar replaces the page tree
- **WHEN** the journal plugin is active, a notebook is open, and the user activates the sidebar journal view toggle
- **THEN** the sidebar shows a calendar for the current local month instead of the page tree and the toggle reports a pressed state

#### Scenario: Selecting an existing day opens its entry
- **WHEN** the user selects a calendar day whose journal note already exists
- **THEN** the existing note opens unchanged in Read view and the calendar view remains displayed

#### Scenario: Selecting a missing day creates its entry
- **WHEN** the user selects a calendar day whose journal note does not exist
- **THEN** the note is created at the configured journal path with title `YYYY-MM-DD`, managed front matter, and an available page template body, opens in Edit view, and the day becomes marked

#### Scenario: Calendar navigates between months
- **WHEN** the user activates the previous or next month control in the sidebar calendar
- **THEN** the calendar displays that month with its own day entry marks

#### Scenario: Calendar uses the configured journal folder
- **WHEN** `[journal] folder = "Diario"` and the user views 2026-12
- **THEN** `Diario/2026/12/2026-12-14.md` marks 2026-12-14 and selecting that day opens that note

### Requirement: Calendar marks days with entries
While the journal calendar displays a month, each day MUST be marked when its canonical journal entry exists as a regular non-symlink file and left unmarked otherwise, using a non-color visual cue and accessible entry status.

#### Scenario: Days with and without entries are distinguished
- **WHEN** `Journal/2026/12/2026-12-14.md` exists and `Journal/2026/12/2026-12-15.md` does not
- **THEN** 2026-12-14 is marked and 2026-12-15 is unmarked in the December 2026 calendar

#### Scenario: Marks refresh after entry creation or notebook reload
- **WHEN** a missing day entry is created from the calendar or the notebook is reloaded after files change on disk
- **THEN** the displayed month's day marks reflect whether each canonical journal file exists

#### Scenario: Entry marks are not conveyed by color alone
- **WHEN** a marked day and an unmarked day are inspected in high-contrast or accessibility tools
- **THEN** the marked day has a non-color marker and accessible status that distinguish it from the unmarked day
