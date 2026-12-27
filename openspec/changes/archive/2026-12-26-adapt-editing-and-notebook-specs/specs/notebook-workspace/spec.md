# Spec Delta

## MODIFIED Requirements

### Requirement: Open an existing notebook folder
The application MUST let the user choose an existing local folder through the platform dialog adapter and load it as the active notebook through the Electron host, keeping platform storage/path handling behind core ports.

#### Scenario: Existing folder opens
- **WHEN** the user selects an existing readable folder as a notebook
- **THEN** the application loads its pages and subpages as the active notebook

#### Scenario: Unreadable folder is rejected
- **WHEN** the user selects a folder that cannot be read
- **THEN** the application shows an error and leaves the previous notebook state unchanged

### Requirement: Open notebook from command line or desktop path
Cartapacio MUST accept an optional notebook folder path on startup or through a single-instance open request handled by the Electron lifecycle adapter, open that folder as the active notebook after flushing pending edits, and focus the existing window when a running instance receives the request; invalid or non-folder paths MUST be rejected without changing the active notebook.

#### Scenario: Launch with a notebook folder argument
- **WHEN** the user runs `cartapacio /path/to/notebook` with an existing folder
- **THEN** Cartapacio opens that folder as the active notebook using the normal configuration and initial-or-last-page flow

#### Scenario: Running instance receives a folder path
- **WHEN** Cartapacio is already running and another invocation is started with an existing notebook folder path
- **THEN** the running window becomes active and opens that notebook instead of starting a second window

#### Scenario: Invalid path leaves the current notebook intact
- **WHEN** the supplied path is missing, not a directory, hidden, or unreadable
- **THEN** the application reports a concise error and keeps the previous notebook or placeholder state usable

#### Scenario: Launch without a path keeps existing restore behavior
- **WHEN** Cartapacio starts with no path argument
- **THEN** it restores the last notebook and window state as before
