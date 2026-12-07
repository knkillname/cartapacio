# invalid-files-review Specification

## Purpose

Explain why files are not pages and make repaired files discoverable without modifying user data.

## Requirements

### Requirement: Invalid-files banner

The window SHALL show a persistent banner with the number of ignored and colliding files and a Review action.

#### Scenario: Invalid files present

- **WHEN** the vault scan reports ignored files or collisions
- **THEN** the banner shows the count and is revealed

#### Scenario: No invalid files

- **WHEN** the scan reports none
- **THEN** the banner is hidden

### Requirement: Reason report

Review SHALL list every invalid path and its reason. The report SHALL NOT modify any file.

#### Scenario: Opening the report

- **WHEN** Review is activated
- **THEN** an `Adw.AlertDialog` lists each path and reason

#### Scenario: Copying paths

- **WHEN** Copy Paths is chosen
- **THEN** the paths are written to the clipboard and a toast confirms it

### Requirement: External repair refresh

The invalid report SHALL refresh when an invalid file changes externally.

#### Scenario: Repairing a file

- **WHEN** an invalid file is rewritten as a valid page
- **THEN** it leaves the report and appears in the tree

### Requirement: No automatic data changes

The application SHALL only read invalid files.

#### Scenario: Reviewing invalid files

- **WHEN** the banner or report is opened
- **THEN** the invalid files remain byte-for-byte unchanged
