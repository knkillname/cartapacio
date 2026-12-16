# Spec Delta

## MODIFIED Requirements

### Requirement: Aggregate pending tasks across notes
The Tasks view MUST list every unchecked task across all visible notes in the active notebook, excluding ignored folders and their contents, using the HIG list-view pattern, showing each task's text and the title of its source note as secondary caption text, and MUST exclude done tasks.

#### Scenario: Tasks from multiple notes are collected
- **WHEN** the user opens the Tasks view with pending tasks in several notes
- **THEN** all pending tasks are listed with their text and source note title, and checked tasks are omitted

#### Scenario: Tasks in ignored folders are omitted
- **WHEN** the active notebook ignores a folder that contains pending tasks
- **THEN** those tasks do not appear in the Tasks view while pending tasks from visible pages remain listed

#### Scenario: Empty task list
- **WHEN** the active notebook has no unchecked tasks
- **THEN** the Tasks view shows a symbolic placeholder page with a heading and guidance explaining there are no pending tasks

### Requirement: Refresh tasks with notebook changes
Opening, refreshing, or changing ignored folders for the Tasks view MUST reflect the current note files, including tasks added or removed by edits, new notes, deleted notes, renamed or moved notes, and ignored-folder changes.

#### Scenario: Edited note updates the task list
- **WHEN** the user adds or removes a task in a note and then opens or refreshes the Tasks view
- **THEN** the list shows the current pending tasks from the saved note files

#### Scenario: Ignored folder change refreshes the task list
- **WHEN** the user adds or removes an ignored folder in the active notebook's settings while tasks are shown or later refreshed
- **THEN** the Tasks view and its toggle reflect only tasks from visible pages
