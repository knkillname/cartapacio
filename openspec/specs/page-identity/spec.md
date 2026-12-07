# page-identity Specification

## Purpose

Define canonical page names, slugs, and vault-relative paths so every part of Cartapacio agrees on page identity and safe filesystem locations.

## Requirements

### Requirement: Page name validation

A page name SHALL be a non-empty NFC string containing only Unicode letters, digits, and underscore. Leading digits, Unicode letters, and Python keywords SHALL be accepted. Spaces, hyphens, dots, path separators, and empty names SHALL be rejected.

#### Scenario: Accepting valid page names

- **WHEN** `Roadmap`, `2026_notes`, `diseño`, `a_b`, and `class` are validated as page names
- **THEN** every value is accepted

#### Scenario: Rejecting invalid page names

- **WHEN** `My Page`, `my-page`, `my.page`, an empty string, `..`, or `a/b` is used as a leaf page name
- **THEN** the value is rejected with a validation error

#### Scenario: Rejecting non-NFC input

- **WHEN** a page name contains an NFD `e` followed by a combining acute accent
- **THEN** it is rejected and the error indicates that NFC normalization is required

### Requirement: Slug validation

A slug SHALL be a non-empty vault-relative path of page names separated by `/`, without a `.md` extension or a leading or trailing slash. Empty segments, `.`, and `..` SHALL be rejected.

#### Scenario: Accepting a nested slug

- **WHEN** `Projects/Design/Notes` is validated as a slug
- **THEN** it is accepted

#### Scenario: Rejecting a Markdown extension

- **WHEN** `Projects/Notes.md` is used as a slug
- **THEN** it is rejected with a validation error

#### Scenario: Rejecting invalid segments

- **WHEN** an empty slug, `/Notes`, `Projects//Notes`, or `Projects/../Notes` is used as a slug
- **THEN** it is rejected with a validation error

### Requirement: Slug relationships

A slug SHALL expose its leaf page name, its parent slug or no parent at the top level, and a child slug composed from a valid page name. The display name SHALL be the leaf page name.

#### Scenario: Displaying the leaf name

- **WHEN** the slug `Projects/Design/Notes` is inspected
- **THEN** its leaf page name and display name are `Notes`

#### Scenario: Finding the parent

- **WHEN** the parent of `Projects/Design/Notes` is requested
- **THEN** the result is `Projects/Design`

#### Scenario: Finding a top-level parent

- **WHEN** the parent of `Notes` is requested
- **THEN** no parent is returned

#### Scenario: Adding a child

- **WHEN** the page name `Roadmap` is added as a child of `Projects`
- **THEN** the resulting slug is `Projects/Roadmap`

### Requirement: Vault path safety

A vault path SHALL be a relative POSIX filesystem path inside the vault. The vault root SHALL be representable. Absolute paths and paths containing `..` segments SHALL be rejected.

#### Scenario: Representing the vault root

- **WHEN** the vault root is represented as a vault path
- **THEN** it is accepted and identified as the root

#### Scenario: Accepting a relative path

- **WHEN** `w/diagram.png` is validated as a vault path
- **THEN** it is accepted

#### Scenario: Rejecting an escape

- **WHEN** `/etc/passwd` or `../outside` is used as a vault path
- **THEN** it is rejected with a validation error

#### Scenario: Finding the parent of a vault path

- **WHEN** the parent of `w/diagram.png` is requested
- **THEN** the result is `w`

#### Scenario: Adding a child to a vault path

- **WHEN** `Child.md` is added as a child of `w`
- **THEN** the resulting vault path is `w/Child.md`

### Requirement: Collision keys

Each page name, slug, and vault path SHALL provide a collision key that case-folds its NFC text so callers can detect case-insensitive collisions.

#### Scenario: Detecting a case collision

- **WHEN** the collision keys of `Roadmap` and `roadmap` are compared
- **THEN** the keys are equal

#### Scenario: Keeping distinct names separate

- **WHEN** the collision keys of `Roadmap` and `Notes` are compared
- **THEN** the keys are different

### Requirement: Domain dependency boundary

The page identity domain package SHALL NOT import `gi`, GTK, or Adwaita so value objects can be used and tested without a graphical environment.

#### Scenario: Importing the domain package

- **WHEN** the domain package is imported in a process without GTK
- **THEN** it imports successfully and does not load `gi`
