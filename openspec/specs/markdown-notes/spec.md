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

### Requirement: Managed title and timestamps
Front matter MUST include the managed timestamps `created` and `updated`, and MUST include `title` when the page title is non-empty while omitting `title` for untitled pages. `created` is set once when the note is created and `updated` is refreshed whenever the note is written after an edit.

#### Scenario: New note metadata
- **WHEN** a note is created with a non-empty title
- **THEN** the front matter contains that `title` and valid `created` and `updated` timestamps

#### Scenario: Untitled note omits title
- **WHEN** a note is serialized with an empty title
- **THEN** its front matter omits `title` and still contains valid `created` and `updated` timestamps

#### Scenario: Saving refreshes the update timestamp
- **WHEN** an existing note is written after changing its body or title
- **THEN** `updated` changes to the current time while `created` remains unchanged

### Requirement: Preserve unknown metadata
Saving a note MUST preserve every unrecognized YAML key and value, including nested structures, while only modifying the managed fields and the `tags` metadata when tags are edited in the properties dialog.

#### Scenario: Custom fields survive an edit
- **WHEN** a note contains custom YAML fields such as author data or nested mappings and its body or title is saved
- **THEN** those custom fields remain present with the same values

#### Scenario: Edited tags do not disturb other fields
- **WHEN** the user edits tags in the properties dialog
- **THEN** only the `tags` field changes and all other YAML fields remain present with the same values

### Requirement: Plain Markdown without front matter
A `.md` file without YAML front matter MUST load as a note using its file stem as the title and its filesystem timestamps, and MUST remain untouched until the note is saved.

#### Scenario: Load a plain Markdown file
- **WHEN** a notebook note file has no front matter
- **THEN** the note loads with the file stem as its title and its body as Markdown content

#### Scenario: Saving adds managed metadata
- **WHEN** a previously plain Markdown note is saved
- **THEN** the file is written with valid managed front matter and the original body

### Requirement: Malformed front matter is safe
If a note has malformed YAML front matter, the note codec MUST report an error and MUST NOT overwrite or discard the file.

#### Scenario: Invalid YAML front matter
- **WHEN** the note codec reads a note whose front matter is not valid YAML
- **THEN** it returns an error for that note and leaves the file unchanged

### Requirement: Strict Markdown document parsing
The Markdown parser MUST parse note bodies using strict CommonMark rules, with task lists and any explicitly enabled registered capability extensions, into blocks and inline spans without CamelCase or non-Markdown automatic link syntax. With all optional capabilities disabled, notes retain the strict CommonMark baseline.

#### Scenario: Standard Markdown constructs parse
- **WHEN** the parser reads headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** each construct is represented in the document model as its corresponding standard Markdown structure

#### Scenario: CamelCase and bare URLs stay plain text
- **WHEN** the body contains `SomePageName` or a bare `https://example.com` outside Markdown link syntax
- **THEN** the parser represents them as plain text rather than links

#### Scenario: Disabled optional capabilities keep literal syntax
- **WHEN** all optional capabilities are disabled and the body contains extension syntax such as `$x$` or a fenced `mermaid` block
- **THEN** `$x$` is plain text and the fenced block is an ordinary code block without capability-specific nodes

#### Scenario: Enabled capabilities extend the parsed model without format changes
- **WHEN** a registered parsing capability is enabled and its syntax appears in a note body
- **THEN** the parser produces the capability's extension nodes while the original Markdown bytes and front matter remain unchanged on disk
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
When the application creates a new page through page or journal creation flows, the Markdown body after the YAML front matter MUST begin with a level-one heading containing the page's visible title or ID, followed by a blank line when further body content exists. Existing note files and implicit directory drafts materialized after user editing MUST NOT have headings added on load, rename, move, or ordinary save.

#### Scenario: New titled note starts with a heading
- **WHEN** the application creates a new note file with the visible title `Welcome`
- **THEN** its body begins with `# Welcome` after the front matter while the YAML `title` remains `Welcome`

#### Scenario: New untitled note starts with a placeholder heading
- **WHEN** the application creates an untitled note whose visible placeholder title is `Unnamed Page 2`
- **THEN** its body begins with `# Unnamed Page 2` and its front matter omits `title`

#### Scenario: Created journal note starts with a heading
- **WHEN** the application creates a journal note for `2026-12-14`
- **THEN** its body begins with `# 2026-12-14` and its front matter title is `2026-12-14`

#### Scenario: Renaming does not rewrite the body heading
- **WHEN** a note with body `# Previous Title` is renamed to `Renamed Page`
- **THEN** the file and YAML `title` update while the body still begins with `# Previous Title`

#### Scenario: Existing note saves keep the original body
- **WHEN** an existing note without a body heading is edited and saved, or an implicit directory draft is materialized from user-edited content
- **THEN** the saved body contains only the user's content and no automatically inserted title heading
