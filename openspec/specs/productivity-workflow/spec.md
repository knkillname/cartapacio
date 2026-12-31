# productivity-workflow Specification

## Purpose

Provide a first-party productivity workflow over ordinary Markdown notes, enabled by default and configurable per notebook, covering localized layout configuration, capture, clarification, projects, next actions, situational views, and review without external storage or services.

## Requirements

### Requirement: Productivity plugin identity and activation
The compiled first-party shell plugin registry MUST include an available, notebook-scoped `productivity` plugin enabled by default, with localized label and description in every shipped locale. While active it MUST expose its entry points and views; disabling it MUST remove them immediately, leave any active view, and preserve all note bytes.

#### Scenario: Registered and enabled by default
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `productivity` plugin descriptor is available, notebook-scoped, and active by default

#### Scenario: Localized plugin identity
- **WHEN** the interface is shown in English, Spanish, French, German, Brazilian Portuguese, or Italian
- **THEN** the plugin label and description appear translated in that locale without using a trademarked methodology name

#### Scenario: Disabling removes productivity surfaces
- **WHEN** the user disables the productivity plugin while one of its views or capture surfaces is open
- **THEN** the shell leaves that view, hides entry points and shortcuts immediately, and leaves every note file unchanged

#### Scenario: Re-enabling restores productivity surfaces
- **WHEN** the user re-enables the productivity plugin in Notebook Settings
- **THEN** its entry points and views become available again without restarting or rewriting notes

### Requirement: Configurable productivity layout
`[productivity]` MUST configure notebook-relative `inbox`, `actions`, `waiting`, `someday` note paths and a `projects_folder`. Paths MUST be validated as contained, non-ignored Markdown or folder paths. Workflow operations MUST require valid values for the paths they use and MUST show actionable guidance instead of silently targeting another file.

#### Scenario: Complete layout is used
- **WHEN** `cartapacio.toml` contains valid inbox, actions, waiting, someday, and projects-folder values
- **THEN** capture, clarification, views, and project creation use exactly those configured locations

#### Scenario: Invalid or ignored paths are rejected
- **WHEN** a configured note path escapes the notebook, is not Markdown, or lies inside an ignored folder
- **THEN** that value is rejected with a diagnostic, operations needing it show configuration guidance, and no other file is substituted

#### Scenario: Repointing leaves existing notes untouched
- **WHEN** the user changes a configured productivity path to a different note or folder
- **THEN** future operations use the new location while all notes at the previous location remain unchanged

#### Scenario: Unconfigured operation explains setup
- **WHEN** a workflow operation needs a missing or unconfigured path
- **THEN** the user receives guidance to configure the productivity layout and no file is created or modified by that failed attempt

### Requirement: Locale-suggested layout initialization
First-time setup MUST prefill the layout editor with suggestions for the active interface locale, covering every shipped locale and using English as fallback. Accepting the setup MUST persist explicit paths in `cartapacio.toml`; later interface language changes MUST NOT rename, move, or reinterpret configured notes or folders.

#### Scenario: Each shipped locale has localized suggestions
- **WHEN** first-time setup opens with English, Spanish, French, German, Brazilian Portuguese, or Italian active
- **THEN** the suggested inbox, actions, waiting, someday, and projects locations use that locale's documented names

#### Scenario: Unknown locale falls back to English
- **WHEN** first-time setup opens with an unsupported or missing locale
- **THEN** the prefilled suggestions use the English layout

#### Scenario: Accepted suggestions are persisted explicitly
- **WHEN** the user accepts the suggested layout
- **THEN** all configured paths are written to `cartapacio.toml` with format-preserving updates and become the authoritative layout

#### Scenario: Language change preserves paths
- **WHEN** the user changes the application language after the layout has been saved
- **THEN** visible labels and dates translate while configured paths and existing note names remain unchanged

#### Scenario: Resetting suggestions does not move notes
- **WHEN** the user requests suggestions for the current language in the layout editor without saving
- **THEN** only the editor fields change and no note or folder is renamed, moved, or created

### Requirement: On-demand productivity notes
Configured list notes and newly created project notes MUST be marker-valid Cartapacio notes with managed frontmatter created on first write, creating missing folders. Existing marker-valid notes MUST preserve unrelated content, comments, metadata, and formatting except for targeted edits; existing non-notes MUST NOT be overwritten or converted.

#### Scenario: First capture creates inbox
- **WHEN** a valid inbox path does not exist yet and the first item is captured
- **THEN** missing parent folders are created and the inbox is written as a marker-valid Cartapacio note containing the captured item

#### Scenario: Existing note keeps unrelated content
- **WHEN** an item is appended to an existing marker-valid list note
- **THEN** all prior bytes and metadata outside the targeted append remain unchanged apart from the normal managed timestamp update

#### Scenario: Non-note target is refused
- **WHEN** a configured productivity path already contains Markdown that is not a marker-valid Cartapacio note
- **THEN** the operation fails with a clear message and the existing file is left byte-for-byte unchanged

#### Scenario: Missing project folder is created
- **WHEN** the user creates the first project and the configured projects folder does not exist
- **THEN** the missing folder path is created before the marker-valid project note is written

### Requirement: Quick capture
While the plugin is active, an application-wide quick-capture action MUST open a focused single-field surface that appends entered text as one top-level Markdown bullet to the configured inbox without requiring classification. It MUST offer Undo, retain failed input for retry, and MUST NOT create a checkbox.

#### Scenario: Capture appends a raw bullet
- **WHEN** the user enters an idea in quick capture and confirms
- **THEN** one top-level `- ` bullet is appended to the inbox, the surface closes, a confirmation with Undo appears, and no task checkbox is created

#### Scenario: Multiline input stays one item
- **WHEN** the user captures text containing multiple lines
- **THEN** the text is stored as one list item with continuation lines indented under that item

#### Scenario: Failed capture keeps input
- **WHEN** writing the inbox fails
- **THEN** the capture surface stays open with the entered text, an error is shown, and no partial item is left in the file

#### Scenario: Unconfigured first capture offers setup
- **WHEN** the user invokes quick capture after enabling the plugin without a layout
- **THEN** the localized setup is offered first and, after accepting it, the entered text remains available to complete the capture

#### Scenario: Undo removes only the captured item
- **WHEN** the user activates Undo immediately after a successful capture and the appended item is still unchanged
- **THEN** exactly that appended item is removed without removing other edits made elsewhere

#### Scenario: No capture entry when unavailable
- **WHEN** the plugin is disabled or no notebook is open
- **THEN** the quick-capture entry point and shortcut are not exposed

### Requirement: Inline capture field
While the Productivity view is open, it MUST show an always-visible Quick Capture field focused by default, with an adjacent Capture button and a gear button that opens Layout Settings. Submitting the field MUST use the same capture path, clear it on success, retain input on failure or setup, and keep focus available for the next idea.

#### Scenario: View opens with focused capture field
- **WHEN** the user opens the Productivity view while the plugin is active
- **THEN** the inline Quick Capture field is visible and has keyboard focus

#### Scenario: Inline capture keeps focus for the next idea
- **WHEN** the user types an idea and presses Enter or activates Capture
- **THEN** the idea follows the normal capture path, the field clears on success, and focus returns to the field

#### Scenario: Gear opens layout settings
- **WHEN** the user activates the Layout Settings gear button by keyboard or pointer
- **THEN** the accessible Productivity Layout dialog opens and focus returns to the gear when it closes

### Requirement: Capture safety with open notes
Quick capture MUST coordinate with the open-note editor session. When the inbox is open, capture MUST update that buffer without a host write racing autosave; when closed, it MUST use baseline-checked atomic append. Conflicts MUST NOT lose captured text or overwrite unrelated edits.

#### Scenario: Inbox open with unsaved edits
- **WHEN** the inbox is open with unsaved edits and the user captures an item
- **THEN** the item is inserted into the open buffer while the unsaved edits remain, and the normal save path persists both

#### Scenario: Inbox open and clean
- **WHEN** the inbox is open without unsaved edits and the user captures an item
- **THEN** the editor buffer and file both contain the appended item with an updated baseline

#### Scenario: Inbox closed uses atomic append
- **WHEN** the inbox is not open and a capture is confirmed
- **THEN** the host performs a baseline-checked atomic append and refreshes notebook state

#### Scenario: External change conflicts safely
- **WHEN** the closed inbox changed on disk after its baseline was read
- **THEN** capture reports a conflict, preserves the entered text for retry, and does not overwrite the external change

### Requirement: Clarification decisions
The clarification surface MUST present inbox items one at a time and permit editing before one decision: discard, reference, someday, next action, scheduled action, waiting item, do-now, or project creation. Each decision MUST apply its destination semantics and then advance to the next item.

#### Scenario: Discard removes with undo
- **WHEN** the user discards a non-actionable item
- **THEN** the item is removed from the inbox with an Undo action and the note file itself is not Trash-deleted

#### Scenario: Reference becomes a normal note
- **WHEN** the user clarifies an item as reference by creating a new note or choosing an existing note
- **THEN** the content is saved in the chosen normal note and the inbox item is removed only after that save succeeds

#### Scenario: Someday item is parked without a checkbox
- **WHEN** the user clarifies an item as someday
- **THEN** it is stored as a top-level bullet without a checkbox in the configured someday note and no longer appears in active action views

#### Scenario: Next action is filed
- **WHEN** the user clarifies an actionable item as a next action
- **THEN** it is appended as a top-level unchecked task to a chosen active project note or to the actions note, with any confirmed context, time, and energy annotations

#### Scenario: Multi-step item creates a project
- **WHEN** the user marks an actionable item as requiring multiple steps
- **THEN** the user is asked for an outcome, a marker-valid active project note is created in the configured projects folder, and the clarified action is stored in that project without losing the item

#### Scenario: Waiting and scheduled items capture their constraints
- **WHEN** the user clarifies an item as waiting or scheduled
- **THEN** waiting requires no schedule but stores an optional follow-up date, scheduled requires a valid date, and both are stored as unchecked tasks that are excluded from next actions

#### Scenario: Immediate action stays visible
- **WHEN** the user chooses to do an item now
- **THEN** the item remains available in a temporary focus surface until the user marks it done or returns it unchanged to the inbox

### Requirement: No-loss clarification transitions
Cross-note clarification MUST write and verify the destination before removing the source item. If destination writing, validation, or source conflict checks fail, the source item MUST remain unchanged. Stale views MUST NOT overwrite externally edited lines.

#### Scenario: Destination failure leaves source intact
- **WHEN** writing the destination note fails during clarification
- **THEN** the inbox item remains present with identical content and no partial destination item is reported as saved

#### Scenario: Stale source is not overwritten
- **WHEN** the inbox note changed on disk after the clarification view loaded it
- **THEN** the operation reports a conflict, refreshes the item, and neither removes nor overwrites the externally edited content

#### Scenario: Interrupted move can duplicate but never lose
- **WHEN** a move is interrupted after the destination write and before source removal
- **THEN** the item remains in the inbox and also exists at the destination so the user can resolve the duplicate without data loss

### Requirement: Portable productivity metadata
Project and action state MUST live in ordinary Markdown using a `productivity` frontmatter mapping for project outcome and status and documented locale-neutral inline annotations for action type, optional context, duration, energy, schedule, and follow-up. Unknown metadata and text MUST be preserved, and malformed productivity metadata MUST be diagnosed rather than silently rewritten.

#### Scenario: Project metadata identifies a project
- **WHEN** a marker-valid note has `productivity.outcome` and `productivity.status` set to `active`, `someday`, or `done`
- **THEN** the note is recognized as a project with that outcome and status while preserving all other frontmatter

#### Scenario: Action annotations are recognized
- **WHEN** a top-level task contains documented annotations for context, duration, energy, waiting, follow-up, or schedule
- **THEN** the workflow exposes those attributes while preserving the original Markdown line

#### Scenario: Stored metadata is locale-neutral
- **WHEN** the interface language changes or the note is read by another shipped locale
- **THEN** stored statuses, dates, durations, energy values, and annotation tokens keep their canonical forms

#### Scenario: Malformed metadata is reported
- **WHEN** project frontmatter or an action annotation has an unsupported value
- **THEN** the affected item is surfaced as a diagnostic rather than silently dropped, guessed, or rewritten

### Requirement: Projects and next actions
Active project notes MUST be discovered anywhere in visible notebook paths. Top-level unchecked tasks in active projects and the actions note MUST be next actions except waiting or scheduled items; nested tasks MUST NOT be collected. Projects with no next action, scheduled item, or waiting item MUST be reported as stalled.

#### Scenario: Next actions aggregate with source captions
- **WHEN** active projects and the actions note contain top-level unchecked tasks
- **THEN** the next-actions view lists them with their source project or note title and excluded annotations removed from the displayed action text

#### Scenario: Waiting and scheduled tasks are separated
- **WHEN** a top-level task carries a waiting or scheduled annotation
- **THEN** it appears in the corresponding waiting or scheduled surface and not in next actions

#### Scenario: Nested, fenced, ignored, and inactive items are excluded
- **WHEN** candidate tasks are nested under another item, appear in a fenced code block, lie in an ignored folder, or belong to a someday or done project
- **THEN** they are not collected as active next actions and their files remain unchanged

#### Scenario: Stalled project is detected
- **WHEN** an active project has no pending next action, scheduled task, or waiting task
- **THEN** it is marked as stalled in project and review surfaces without creating or modifying tasks

#### Scenario: Completing a project does not alter tasks
- **WHEN** the user changes a project with open tasks to `done`
- **THEN** a warning identifies the open tasks, and no task is marked done, deleted, or moved without explicit user confirmation

#### Scenario: Completing an action updates its source
- **WHEN** the user completes an action from a productivity view
- **THEN** its source task marker becomes checked, unrelated content is preserved, the managed timestamp is refreshed, and the action leaves active views

### Requirement: Situational views and Today
Productivity views MUST derive next actions, projects, waiting items, scheduled commitments, someday items, and Today from current files. Next actions MUST be filterable by context, available time, and energy without hiding unannotated items; Today MUST show local-day scheduled or overdue commitments and due follow-ups without automatic scheduling or priority scoring.

#### Scenario: Filters include unannotated actions
- **WHEN** the user filters next actions by context, time available, or energy
- **THEN** matching annotated actions are shown and actions without the relevant annotation remain reachable in an explicit unclassified or unestimated group rather than disappearing

#### Scenario: Scheduled items appear on their local date
- **WHEN** a scheduled task's local date arrives or has passed while still unchecked
- **THEN** Today shows it as due today or overdue and offers explicit completion or rescheduling

#### Scenario: Waiting follow-up is surfaced
- **WHEN** a waiting task has a follow-up date on or before today
- **THEN** Today and review surface the follow-up without silently checking, removing, or creating another task

#### Scenario: No automatic scheduling or scoring
- **WHEN** productivity views load or refresh
- **THEN** they do not write calendar entries, assign priority scores, or reorder actions by an undisclosed ranking

#### Scenario: External note changes refresh views
- **WHEN** notes are edited, created, renamed, moved, deleted, or ignored outside the productivity view
- **THEN** productivity views refresh to reflect current visible files without stale shadow state

### Requirement: Resumable review
A resumable review surface MUST expose inbox residue, upcoming and overdue scheduled commitments, stalled projects, waiting follow-ups, someday items, and loose-end capture. Finishing MUST record only a completion timestamp in app-local notebook state and MUST NOT edit notes automatically or compute scores, streaks, or compliance metrics.

#### Scenario: Review collects required signals
- **WHEN** the user opens review
- **THEN** it shows remaining inbox items, scheduled commitments, stalled projects, waiting follow-ups, someday items, and a capture action derived from current notes

#### Scenario: Review can be resumed
- **WHEN** the user closes review before finishing and reopens it later for the same notebook
- **THEN** the incomplete review resumes without losing progress or modifying notes

#### Scenario: Finishing records local state only
- **WHEN** the user finishes review without performing explicit edits
- **THEN** only the app-local last-review timestamp changes and every notebook note remains byte-for-byte unchanged

#### Scenario: Review uses explicit user actions
- **WHEN** the user reschedules, completes, promotes, discards, stalls, or updates a project during review
- **THEN** each change uses the same validated workflow operation as outside review and can fail without partial loss

#### Scenario: No scores or streaks
- **WHEN** review or productivity status is displayed
- **THEN** no completion score, streak, percentage, or compliance metric is computed or persisted

### Requirement: Productivity localization and accessibility
Every productivity control, dialog, toast, error, accessible name, date, duration, and status MUST be localized in all shipped interface locales and operable by keyboard with visible focus, single-click activation, non-color-only cues, and HIG patterns. Language changes MUST translate labels immediately without changing stored metadata or configured paths.

#### Scenario: Every shipped locale is translated
- **WHEN** localization checks inspect the productivity surfaces for English, Spanish, French, German, Brazilian Portuguese, and Italian
- **THEN** all user-visible strings, including plugin metadata, accessible names, errors, and dates, have complete catalog entries with no fuzzy or untranslated productivity messages

#### Scenario: Keyboard-only workflow
- **WHEN** a keyboard-only user invokes capture, clarifies an item, filters actions, opens a project, and completes a review
- **THEN** every control is reachable in logical order, activates with Enter or Space as appropriate, and shows a visible focus indicator

#### Scenario: Status is not conveyed by color alone
- **WHEN** stalled projects, waiting items, scheduled items, overdue commitments, and selected views are displayed in any theme or high-contrast mode
- **THEN** each state has a text, shape, or accessible-name cue in addition to color

#### Scenario: Language switch updates labels only
- **WHEN** the user changes the interface language while productivity views are open
- **THEN** labels, dates, and durations update to the new locale while configured paths, note names, stored annotations, and action state remain unchanged

#### Scenario: Empty and error states are accessible
- **WHEN** an inbox, project list, or review section is empty or an operation fails
- **THEN** a localized, keyboard-readable status or error is exposed with a clear next step and failed input is not silently discarded

### Requirement: Indexed productivity overview summaries
Productivity overview MUST derive project discovery and counts from disposable per-page productivity summaries maintained by reconcile/save invalidation instead of rereading every visible note on each overview request. It MUST preserve configured inbox/actions/waiting/someday behavior, project metadata parsing, diagnostics, optional annotations, task ordering, and no-shadow-database notebook rules.

#### Scenario: Overview reuses project summaries
- **WHEN** Productivity view refreshes on a large notebook with valid indexed page summaries
- **THEN** projects, next/waiting/scheduled counts, and diagnostics come from indexed project summaries plus configured layout notes without rereading unrelated note bodies

#### Scenario: Mutations invalidate affected summaries
- **WHEN** a project note is edited, created, deleted, renamed, or changed externally
- **THEN** the next productivity overview reflects updated outcome/status/tasks while preserving explicit external-change behavior

#### Scenario: Malformed metadata and annotations stay accurate
- **WHEN** project metadata or inline task annotations are malformed or have context/time/energy fields
- **THEN** overview diagnostics and parsed actions match a fresh full parse and never write inside notebooks
