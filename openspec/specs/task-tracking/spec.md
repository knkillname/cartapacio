# task-tracking Specification

## Purpose
Collects pending Markdown task list items from all notebook notes and lets the user complete them from a single accessible HIG list view.

## Requirements

### Requirement: Markdown task list syntax
A Markdown task list item MUST be a list item with optional leading indentation, a list marker, `[ ]` for a pending task or `[x]` or `[X]` for a done task, and task text on the same line; the task text is the trimmed content after the marker on that line.

#### Scenario: Pending and done tasks are recognized
- **WHEN** a note contains `- [ ] Buy milk` and `- [x] Send letter`
- **THEN** the first line is treated as a pending task with text `Buy milk` and the second as a done task with text `Send letter`

#### Scenario: Other list items are not tasks
- **WHEN** a note contains a plain bullet item or paragraph text without a task checkbox marker
- **THEN** it is not treated as a task

### Requirement: Ignore task-like text in code blocks
Task-like lines inside fenced code blocks MUST NOT be treated as tasks in the preview or in the task view.

#### Scenario: Fenced example is ignored
- **WHEN** a note contains `- [ ] Example` inside a fenced code block
- **THEN** that line does not appear as a task and is not listed in the Tasks view

### Requirement: Tasks view toggle
The header bar MUST provide a Tasks toggle control with accessible name and tooltip `Tasks` that switches the content area between the Tasks view and note content only while the `tasks-explorer` shell plugin is enabled. The `tasks-explorer` plugin MUST be registered disabled by default, and its Notebook Settings override row MUST let users enable or disable the explorer immediately for the active notebook.

#### Scenario: Opening and closing the Tasks view
- **WHEN** the `tasks-explorer` plugin is enabled and the user activates the Tasks toggle once and then again
- **THEN** the content area shows the Tasks view first and then returns to the previous note content

#### Scenario: Tasks explorer is disabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `tasks-explorer` plugin resolves inactive and the Tasks toggle is hidden when a notebook is open

#### Scenario: Disabled plugin hides the Tasks explorer
- **WHEN** the `tasks-explorer` plugin is disabled for the active notebook in Notebook Settings
- **THEN** the header bar does not show the Tasks toggle, keyboard shortcuts cannot open the Tasks view, and note content or the placeholder remains available

#### Scenario: Disabling the plugin while viewing tasks
- **WHEN** the user disables the `tasks-explorer` plugin while the Tasks view is displayed
- **THEN** the shell leaves the Tasks view, restores the previous note content or placeholder, hides the Tasks toggle, and leaves note files unchanged

#### Scenario: Task syntax remains baseline Markdown
- **WHEN** the `tasks-explorer` plugin is disabled and a note contains `- [ ]` task items
- **THEN** Read view still renders task list checkboxes and the editor still shows raw Markdown task syntax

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

### Requirement: Open source note from a task
Activating a task row outside its checkbox by a single click or keyboard action MUST open the task's source note in the content area and select it in the sidebar.

#### Scenario: Navigate to source note
- **WHEN** the user activates the text of a task listed in the Tasks view
- **THEN** the source note opens in the content area and its sidebar row is shown as active

### Requirement: Complete a task from the Tasks view
Toggling a task checkbox in the Tasks view MUST change its source marker to `[x]`, preserve all other content and metadata, refresh the note's `updated` timestamp, and remove the task from the pending list.

#### Scenario: Checking a task updates its note
- **WHEN** the user checks a pending task in the Tasks view
- **THEN** the source note marker becomes `[x]`, the rest of the note file is preserved apart from the refreshed update timestamp, and the task disappears from the pending list

### Requirement: Accessible task controls
Each task checkbox MUST expose an accessible name that includes its task text and completion effect, task rows and the Tasks toggle MUST be keyboard-operable, and interactive controls MUST have comfortable click targets with no hover-only or double-click-only actions.

#### Scenario: Task controls are accessible
- **WHEN** the Tasks view is inspected with accessibility tools and used with the keyboard only
- **THEN** the toggle and every task checkbox expose descriptive accessible names, focus is visible and logical, and tasks can be opened and completed without a pointer

### Requirement: Task toggle failure is safe
If saving a toggled task fails, the application MUST show a brief toast error and leave the source file unchanged with the task still listed as pending.

#### Scenario: Source note cannot be saved
- **WHEN** writing the source note fails after the user checks a task
- **THEN** a short toast error is shown, the file remains unchanged, and the task stays in the pending list

### Requirement: Refresh tasks with notebook changes
Opening, refreshing, or changing ignored folders for the Tasks view MUST reflect the current note files, including tasks added or removed by edits, new notes, deleted notes, renamed or moved notes, and ignored-folder changes.

#### Scenario: Edited note updates the task list
- **WHEN** the user adds or removes a task in a note and then opens or refreshes the Tasks view
- **THEN** the list shows the current pending tasks from the saved note files

#### Scenario: Ignored folder change refreshes the task list
- **WHEN** the user adds or removes an ignored folder in the active notebook's settings while tasks are shown or later refreshed
- **THEN** the Tasks view and its toggle reflect only tasks from visible pages

### Requirement: Task list preview
The preview MUST render task list items with visually distinct checked and unchecked checkbox shapes while the editor keeps the raw Markdown checkbox syntax, and MUST NOT rely on color alone to distinguish task states. Pending markers MUST use a cross shape and completed markers a check shape, styled with colorblind-safe red and green semantic colors in normal light and dark styles that flatten to foreground ink in high-contrast mode.

#### Scenario: Task list rendering
- **WHEN** the preview displays pending and done task list items
- **THEN** pending items appear with a red `☒` cross marker and done items with a green `☑` check marker on the active Read-view background, while the editor still shows `[ ]` and `[x]` text

#### Scenario: High contrast preserves task shapes
- **WHEN** high-contrast mode is enabled while the preview displays pending and done task list items
- **THEN** both marker colors flatten to the system foreground while the cross and check shapes remain distinct without relying on color alone

### Requirement: Cached lexical task extraction
Task aggregation MUST use a linear code-fence-aware lexical scan or validated cached per-page task summary instead of full Markdown AST parsing of every note body. Task summaries MUST be invalidated on save, delete, rename, completion, or external change and MUST preserve exact task syntax, code-block exclusion, marker offsets, ordering, and ignored-folder rules.

#### Scenario: Unrelated large notes are not parsed for tasks
- **WHEN** a note contains no candidate task marker or is a multi-megabyte body without tasks
- **THEN** task collection skips full Markdown parsing and produces no false tasks

#### Scenario: Cached tasks accelerate repeated collection
- **WHEN** Tasks view collects tasks from an open notebook with a valid per-page task cache
- **THEN** unchanged pages reuse cached task entries and only changed or new pages are rescanned, producing the same pending/done task list and marker offsets

#### Scenario: Task cache invalidates after mutations
- **WHEN** a task is completed, a note is saved or deleted, or an external change updates a note
- **THEN** the next collection reflects the new task state, offsets, and absence without stale entries

#### Scenario: Code fences and non-task lines stay excluded
- **WHEN** a note contains `- [ ]` examples inside fenced/indented code blocks or checkbox-like paragraph text
- **THEN** those lines are excluded exactly as before and completion markers remain byte-safe
