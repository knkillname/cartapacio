# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Managed title and timestamps`
  TO: `### Requirement: Managed timestamps`

## MODIFIED Requirements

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
