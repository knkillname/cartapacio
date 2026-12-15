# Spec Delta

## ADDED Requirements

### Requirement: Sidebar note context menu
The sidebar MUST open a context menu for a note row from secondary click or the keyboard Menu key / `Shift+F10`, containing `Rename…`, `Move…`, and `Delete`. The menu MUST target the note row that opened it and MUST reuse the existing note action dialogs, validation, unsaved-changes guard, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens context menu
- **WHEN** the user secondary-clicks a note row in the sidebar
- **THEN** a context menu anchored to that row opens with `Rename…`, `Move…`, and `Delete` and targets that note

#### Scenario: Keyboard opens context menu
- **WHEN** a note row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens for that note and is operable with arrow keys, Return, and Esc

#### Scenario: Context action targets the clicked note
- **WHEN** the user opens the context menu on a note that is not the currently open note and chooses an action
- **THEN** the action applies to that note without changing the open editor content, except that deleting the open note or a guarded change follows the existing open-note behavior

#### Scenario: Context actions match the note menu
- **WHEN** the user chooses `Rename…`, `Move…`, or `Delete` from the context menu
- **THEN** the existing rename, move, or delete flow runs for the target note with the same dialogs, inline validation, Save / Discard / Cancel guard when the open note has unsaved changes, undo toast, sidebar refresh, and error feedback as the header bar Note Menu

### Requirement: Sidebar folder context menu
The sidebar MUST open a context menu for a folder row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Note in Folder…`. Choosing it MUST open the New Note dialog targeting that folder.

#### Scenario: Folder context menu opens
- **WHEN** the user secondary-clicks a folder row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Note in Folder…` targeting that folder

#### Scenario: Keyboard opens folder context menu
- **WHEN** a folder row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same folder context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Create note from folder context menu
- **WHEN** the user chooses `New Note in Folder…` and confirms a title
- **THEN** the note is created inside that folder and opened for editing
