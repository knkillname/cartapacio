# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Malformed front matter is safe
If a `.md` file has malformed YAML front matter or invalid managed fields, it MUST NOT be treated as a Cartapacio note and its file MUST NEVER be overwritten or discarded. Inside a page bundle it is handled as an asset; outside any bundle it is ignored.

#### Scenario: Invalid YAML front matter
- **WHEN** the note codec encounters a `.md` file whose front matter is not valid YAML or has an invalid managed field
- **THEN** the file is not loaded as a note, its bytes remain unchanged, and inside a page bundle it is treated as an asset while outside any bundle it is ignored

## REMOVED Requirements

### Requirement: Plain Markdown without front matter
**Reason**: Cartapacio 1.0 identity is keyed by the explicit `mime` marker header; plain Markdown files are no longer Cartapacio notes and are handled as assets inside bundles or ignored outside them.
**Migration**: None; pre-1.0 files without `mime: application/x-cartapacio-note` are not migrated automatically.
