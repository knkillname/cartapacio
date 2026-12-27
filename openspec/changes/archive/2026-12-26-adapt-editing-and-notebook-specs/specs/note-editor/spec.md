# Spec Delta

## MODIFIED Requirements

### Requirement: Edit view styles raw CommonMark source
Edit view MUST use CodeMirror 6 with decorations calculated from the isomorphic source model to style supported CommonMark constructs in place while every source character stays visible and editable in the active system monospace font at one stable size. Markers MUST be subdued; headings, strong, emphasis, quotes, lists, task markers, and thematic breaks MUST get semantic cues without changing note bytes. No syntax beyond strict CommonMark and task lists is added.

#### Scenario: Inline constructs styled with visible markers
- **WHEN** a page body contains headings, strong emphasis, emphasis, inline code, and links in Edit view
- **THEN** the content is styled with semantic visual cues while all Markdown markers remain visible, subdued, and editable with the original buffer text unchanged

#### Scenario: Headings keep body size
- **WHEN** a page contains headings from H1 through H6 in Edit view
- **THEN** each heading stays at the same monospace text size as body text and is distinguished by weight and heading color with its `#` markers subdued

#### Scenario: Emphasis uses true italic with non-oblique fallback
- **WHEN** a page contains emphasized text in Edit view
- **THEN** it renders with a non-synthesized italic or designed oblique face only when the active monospace family provides one; otherwise it renders with medium weight and secondary ink without an italic, oblique, or synthesized oblique face

#### Scenario: Block constructs styled in place
- **WHEN** a page contains block quotes, ordered or unordered lists, task markers, thematic breaks, and fenced or indented code blocks in Edit view
- **THEN** each construct receives its semantic visual cue while all source markers remain visible and editable

#### Scenario: Incomplete markup stays plain while typing
- **WHEN** the user types an incomplete construct such as an unclosed emphasis span or code fence in Edit view
- **THEN** the incomplete text appears as plain source text until the parser recognizes a complete construct, and the buffer content is never rewritten

### Requirement: Crash recovery snapshots for unsaved edits
While a page or draft has unsaved title or body changes, the application MUST maintain a recovery snapshot outside the notebook under the platform state directory and MUST clear it after a successful save or explicit discard; snapshots MUST NOT create or modify notebook files. Parsing/rendering work MUST run off the typing critical path with Web Worker/debounce/block memoization and lazy capability rendering.

#### Scenario: Modified page is snapshotted outside the notebook
- **WHEN** the user modifies a page body or title and leaves it unsaved
- **THEN** a recovery snapshot is persisted under the user state directory and no new file or change appears inside the notebook folder

#### Scenario: Unclean exit shows a persistent recovery banner
- **WHEN** the application exits without saving a snapshot and starts again
- **THEN** the main window shows a persistent recovery banner with a `Review` action instead of popping up an unsolicited dialog, and the user can open the recovery list deliberately to restore the page into the editor or discard it

#### Scenario: Recovery list actions are explicit
- **WHEN** the user activates `Review` on the recovery banner
- **THEN** an accessible modal recovery list opens with parent window, initial focus, localized `Restore` and `Discard` actions, and `Esc`/cancel closes it without changing snapshots or notebook files

#### Scenario: Save or discard clears the snapshot
- **WHEN** the user saves the page successfully or explicitly discards its recovery snapshot
- **THEN** the corresponding snapshot is removed and a later clean start does not offer it again

#### Scenario: Recovered draft still materializes only on save
- **WHEN** the user restores a recovery snapshot for a pending or missing-link draft
- **THEN** the draft returns to Edit view in memory and its `.md` file is created only when the user explicitly saves it

### Requirement: External change detection before saving
Before writing an existing note, the application MUST compare the current on-disk file snapshot against the content hash, size, modification time, and baseline captured when that note was loaded or last saved, and MUST NOT silently overwrite externally changed, deleted, or replaced files. Watcher notifications MAY mark the page externally changed but MUST NOT replace dirty content or show an unsolicited dialog.

#### Scenario: External edit stops an overwrite
- **WHEN** a note is changed on disk by another program while it is open and the user attempts to save local edits
- **THEN** the save is blocked, the editor content remains intact, and the application presents a conflict with explicit reload, overwrite, and cancel choices

#### Scenario: External deletion stops recreation without confirmation
- **WHEN** an open note is deleted or moved externally and the user attempts to save local edits
- **THEN** the save is blocked and the user must explicitly choose whether to recreate the file or cancel

#### Scenario: Non-note replacement is never overwritten
- **WHEN** an open note path is replaced externally by a file that is no longer a valid Cartapacio note
- **THEN** the application refuses to overwrite it and reports the conflict without deleting or modifying the replacement file

#### Scenario: Unchanged disk file saves normally
- **WHEN** the on-disk note still matches the loaded or last-saved snapshot and the user saves edits
- **THEN** the note is saved atomically and the conflict baseline is updated to the newly saved contents
