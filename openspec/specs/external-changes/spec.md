# external-changes Specification

## Purpose

Keep the reader synchronized with external file changes without silently losing local edits.

## Requirements

### Requirement: Watch the loaded vault

The application SHALL watch the loaded vault and stop watching when the vault
changes or the window closes.

#### Scenario: External modification

- **WHEN** the current page file changes outside the application
- **THEN** the watcher delivers an event to the window

### Requirement: Reload clean pages

A clean current page SHALL reload silently when its file changes externally.

#### Scenario: Clean external edit

- **WHEN** the current page has no pending edits and changes on disk
- **THEN** the editor and preview show the external content without a banner

### Requirement: Protect dirty buffers

A dirty current page SHALL NOT be overwritten automatically. The window SHALL
cancel the pending autosave, keep the buffer, and reveal a persistent "Page
Changed on Disk" banner with Review.

#### Scenario: Dirty external edit

- **WHEN** the current page has pending edits and changes on disk
- **THEN** the banner appears and the buffer is preserved

### Requirement: Conflict choices

Review SHALL offer Cancel, Keep Mine, and Reload. Reload SHALL load the disk
version. Keep Mine SHALL write the local buffer explicitly. Cancel SHALL leave
the banner and buffer unchanged.

#### Scenario: Reloading

- **WHEN** Reload is chosen
- **THEN** the editor shows the external document and the banner disappears

#### Scenario: Keeping local edits

- **WHEN** Keep Mine is chosen
- **THEN** the local buffer is written to disk and the banner disappears

#### Scenario: Cancelling

- **WHEN** Cancel is chosen
- **THEN** the banner remains and the local buffer is unchanged

### Requirement: Invalid external pages

If a current file is no longer a valid page, it SHALL leave the tree and the
window SHALL explain why.

#### Scenario: Header removed

- **WHEN** the current page loses its header externally
- **THEN** the page leaves the tree and the window shows an explanation

### Requirement: Self-write suppression

The application's own writes SHALL NOT produce conflict banners.

#### Scenario: Autosave

- **WHEN** the application saves the current page
- **THEN** no external-change banner appears

### Requirement: Read-only feedback

A non-writable current page or vault SHALL show a read-only banner and disable
editing.

#### Scenario: Read-only page

- **WHEN** the current page or vault is not writable
- **THEN** the read-only banner is visible and editing is disabled
