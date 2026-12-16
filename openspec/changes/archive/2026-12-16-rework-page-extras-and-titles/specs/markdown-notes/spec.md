# Spec Delta

## ADDED Requirements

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
