# Spec Delta

## ADDED Requirements

### Requirement: Empty folder placeholder
When no note is open and the user selects a sidebar folder that contains no notes, the content area MUST show an Empty Folder placeholder with a `New Note…` action that opens the New Note dialog targeting that folder. Selecting a folder while a note is open or the Tasks view is active MUST keep the current content visible.

#### Scenario: Empty folder selected
- **WHEN** no note is open and the user selects a sidebar folder that contains no notes
- **THEN** the content area shows an Empty Folder placeholder with a `New Note…` action

#### Scenario: New Note from empty folder placeholder
- **WHEN** the user activates `New Note…` on the Empty Folder placeholder and confirms a title
- **THEN** the note is created inside the selected folder and opened for editing

#### Scenario: Folder selected while note is open
- **WHEN** a note is open and the user selects a sidebar folder
- **THEN** the current note stays visible and the folder becomes the target section for new notes
