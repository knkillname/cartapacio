# save-recovery Specification

## Purpose

Preserve unsaved content through write failures and give the user a clear recovery path.

## Requirements

### Requirement: Save-failure banner

A failed save SHALL reveal a persistent "Could Not Save Page" banner with Retry.

#### Scenario: Permission failure

- **WHEN** writing the page raises a permission error
- **THEN** the banner appears and the editor buffer remains

### Requirement: Buffer and undo retention

A failed save SHALL NOT clear the editor, the pending document, or undo history.

#### Scenario: Inspecting after failure

- **WHEN** a save fails
- **THEN** the text and undo history remain available

### Requirement: Error classification

The application SHALL classify save errors as invalid, permission, disk-full, or
transient and SHALL expose the classification.

#### Scenario: Classifying a permission error

- **WHEN** the save raises `PermissionError`
- **THEN** the reported kind is `permission`

### Requirement: Retry

Retry SHALL flush the pending document and hide the banner on success. Transient
errors SHALL retry automatically up to three times.

#### Scenario: Retrying after repair

- **WHEN** the write problem is fixed and Retry is chosen
- **THEN** the buffer is written and the banner disappears

### Requirement: Details

The application SHALL expose a details dialog naming the error type and
explaining that the buffer is retained.

#### Scenario: Opening details

- **WHEN** Details is requested
- **THEN** the dialog shows the error kind and recovery guidance

### Requirement: Close safety

The window SHALL refuse to close while a save is failing and content would be
lost.

#### Scenario: Closing with a failing save

- **WHEN** close is requested and the pending save still fails
- **THEN** the window remains open and the buffer is retained
