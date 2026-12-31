# markdown-notes Specification

## Purpose
Defines the portable Markdown note format with YAML front matter and the strict Markdown document parsing used by later Cartapacio features.

## Requirements
### Requirement: Markdown file with YAML front matter
Each note MUST be stored as a UTF-8 `.md` file whose YAML front matter appears first, delimited by `---` lines, followed by the Markdown body.

#### Scenario: New note file layout
- **WHEN** the application serializes a new note file
- **THEN** the file starts with a delimited YAML front matter block followed by the Markdown body

#### Scenario: Front matter is separated from the body
- **WHEN** a note is read by the note codec
- **THEN** the YAML front matter is returned as metadata and the Markdown body is returned without those metadata lines

### Requirement: Managed timestamps
Front matter MUST include the managed timestamps `created` and `updated`; `created` is set once when the note is created and `updated` is refreshed whenever the note is written after an edit. `title` MUST NOT be managed or written; legacy `title` metadata MUST be ignored on read and removed when the note is saved. Unknown metadata other than legacy `title` MUST be preserved.

#### Scenario: New note metadata
- **WHEN** a note is created
- **THEN** the front matter contains valid `created` and `updated` timestamps and omits `title`

#### Scenario: Untitled note omits title
- **WHEN** a note is serialized
- **THEN** its front matter still omits `title` and contains valid `created` and `updated` timestamps

#### Scenario: Legacy title metadata is ignored and removed
- **WHEN** an existing note has a legacy YAML `title`
- **THEN** the note loads with its display title derived from its filename, and saving the note omits `title` while keeping unknown metadata

#### Scenario: Saving refreshes the update timestamp
- **WHEN** an existing note is written after changing its body
- **THEN** `updated` changes to the current time while `created` remains unchanged

### Requirement: Preserve unknown metadata
Saving a note MUST preserve every unrecognized YAML key and value, including nested structures, while only modifying the managed fields and the `tags` metadata when tags are edited in the properties dialog.

#### Scenario: Custom fields survive an edit
- **WHEN** a note contains custom YAML fields such as author data or nested mappings and its body or title is saved
- **THEN** those custom fields remain present with the same values

#### Scenario: Edited tags do not disturb other fields
- **WHEN** the user edits tags in the properties dialog
- **THEN** only the `tags` field changes and all other YAML fields remain present with the same values

### Requirement: Malformed front matter is safe
If a `.md` file has malformed YAML front matter or invalid managed fields, it MUST NOT be treated as a Cartapacio note and its file MUST NEVER be overwritten or discarded. Inside a page bundle it is handled as an asset; outside any bundle it is ignored.

#### Scenario: Invalid YAML front matter
- **WHEN** the note codec encounters a `.md` file whose front matter is not valid YAML or has an invalid managed field
- **THEN** the file is not loaded as a note, its bytes remain unchanged, and inside a page bundle it is treated as an asset while outside any bundle it is ignored

### Requirement: Strict Markdown document parsing
The Markdown parser MUST parse note bodies with strict CommonMark, task lists, enabled registered capability extensions (including GitHub-style pipe tables), and the active GitHub Markdown plugin's extensions into blocks and inline spans. CamelCase stays plain; when that plugin is disabled or unavailable, bare URLs and GitHub-only syntax stay plain or ordinary Markdown, and with all optional features disabled the strict CommonMark baseline remains.

#### Scenario: Standard Markdown constructs parse
- **WHEN** the parser reads headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** each construct is represented in the document model as its corresponding standard Markdown structure

#### Scenario: CamelCase and bare URLs stay plain text
- **WHEN** the body contains `SomePageName` or, while the GitHub Markdown plugin is disabled or unavailable, a bare `https://example.com` outside Markdown link syntax
- **THEN** the parser represents them as plain text rather than links

#### Scenario: Disabled optional capabilities keep literal syntax
- **WHEN** all optional capabilities are disabled and the body contains extension syntax such as `$x$`, a fenced `mermaid` block, or a pipe table
- **THEN** `$x$` is plain text, the fenced block is an ordinary code block without capability-specific nodes, pipe-table lines remain ordinary paragraph text, and no table block is produced

#### Scenario: Enabled capabilities extend the parsed model without format changes
- **WHEN** a registered parsing capability is enabled and its syntax appears in a note body
- **THEN** the parser produces the capability's extension nodes while the original Markdown bytes and front matter remain unchanged on disk

#### Scenario: Pipe tables parse only when Tables is enabled
- **WHEN** the Tables capability is enabled and the body contains a GitHub-style pipe table with a header row and delimiter alignments
- **THEN** the parser emits a table block with column alignments, header cells, and body rows of inline spans, while disabling Tables leaves the same source as ordinary paragraph text

#### Scenario: GitHub Markdown plugin extends the parsed model
- **WHEN** the GitHub Markdown plugin is active and the body contains strikethrough, autolink literals, footnotes, a GitHub alert blockquote, safe HTML, or emoji shortcodes
- **THEN** the parser emits the corresponding GitHub Markdown nodes without modifying the original note bytes or front matter

### Requirement: Recognized tags metadata
The note codec MUST recognize a YAML `tags` sequence of strings as editable page tags while preserving any existing non-list or non-string `tags` value untouched.

#### Scenario: Read and write string tags
- **WHEN** a note has `tags` as a YAML sequence of strings and the properties dialog changes that list
- **THEN** the note is serialized with the updated string sequence

#### Scenario: Missing tags start empty
- **WHEN** a note has no `tags` field and the user adds a tag
- **THEN** a `tags` sequence containing that string is written to front matter

#### Scenario: Unexpected tags shape is preserved
- **WHEN** a note has a scalar or mapping `tags` value
- **THEN** saving the note leaves that value unchanged rather than converting or discarding it

### Requirement: New note body title heading
When the application creates a new page through page or journal creation flows, the Markdown body after the YAML front matter MUST begin with a level-one heading containing the display title derived from the page's filename stem, followed by a blank line when further body content exists. Existing note files and implicit directory drafts materialized after user editing MUST NOT have headings added on load, rename, move, or ordinary save.

#### Scenario: New titled note starts with a heading
- **WHEN** the application creates a new note file for the title `Welcome` at `welcome.md`
- **THEN** its body begins with `# Welcome` after the front matter and its front matter omits `title`

#### Scenario: New untitled note starts with a placeholder heading
- **WHEN** the application creates an untitled note whose visible placeholder title is `Unnamed Page 2`
- **THEN** its body begins with `# Unnamed Page 2` and its front matter omits `title`

#### Scenario: Created journal note starts with a heading
- **WHEN** the application creates a journal note for `2026-12-14`
- **THEN** its body begins with `# 2026-12-14` and its front matter omits `title`

#### Scenario: Renaming does not rewrite the body heading
- **WHEN** a note with body `# Previous Title` is renamed to `Renamed Page`
- **THEN** the file name changes to `renamed-page.md` while the body still begins with `# Previous Title`

#### Scenario: Existing note saves keep the original body
- **WHEN** an existing note without a body heading is edited and saved, or an implicit directory draft is materialized from user-edited content
- **THEN** the saved body contains only the user's content and no automatically inserted title heading

### Requirement: Cartapacio note marker header
Every Cartapacio note MUST have YAML front matter whose mapping contains `mime: application/x-cartapacio-note`. The `mime` field is managed: the codec validates it on read, writes it on save, and treats files without the exact marker as non-notes.

#### Scenario: New note writes the marker
- **WHEN** the application serializes or creates a new Cartapacio note
- **THEN** its YAML front matter contains `mime: application/x-cartapacio-note`

#### Scenario: Valid marker note loads
- **WHEN** a `.md` file has YAML front matter with `mime: application/x-cartapacio-note` and valid managed fields
- **THEN** the note codec loads it as a Cartapacio note

#### Scenario: Missing or different marker is not a note
- **WHEN** a `.md` file has no front matter or its `mime` value differs from `application/x-cartapacio-note`
- **THEN** the file is not loaded as a Cartapacio note and its bytes remain unchanged

#### Scenario: Saving preserves the managed marker
- **WHEN** a marker-valid note with unknown YAML keys is saved after editing
- **THEN** the saved front matter keeps `mime: application/x-cartapacio-note` alongside managed and unknown fields

### Requirement: Durable atomic note replacement
Writing an existing note MUST replace it atomically through a sibling temporary file, preserve the original file permissions, flush temporary file data and parent directory metadata before reporting success, and leave no temporary file or partial target after a failed write.

#### Scenario: Existing file permissions are preserved
- **WHEN** a note saved with restricted permissions such as mode `0600` is edited and saved
- **THEN** the saved note keeps the same permission bits instead of resetting them to the process umask default

#### Scenario: Failed replacement leaves the original unchanged
- **WHEN** serialization, temporary-file writing, flushing, or renaming fails while saving an existing note
- **THEN** the original note remains unchanged, no partial contents are written, and any temporary sibling file is removed

#### Scenario: Clean replacement leaves no temporary artifact
- **WHEN** an existing note is saved successfully
- **THEN** the target contains the complete serialized note and no sibling `.tmp` artifact remains

#### Scenario: First save is never partial
- **WHEN** a pending page or missing-link draft is saved for the first time and writing fails
- **THEN** no partial `.md` file remains at the target path and any created parent directories are cleaned up
