# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
