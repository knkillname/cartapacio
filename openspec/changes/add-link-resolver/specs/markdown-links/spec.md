# Spec Delta

## ADDED Requirements

### Requirement: Link target classification

Resolving a destination SHALL classify it as a page, asset, directory,
external URL, or broken link. A page target SHALL expose its slug, an internal
target SHALL expose its vault path, and a broken target SHALL expose a typed
reason.

#### Scenario: Resolving a relative page

- **WHEN** a page at `Nested/Child` links to `../Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving a root page

- **WHEN** a page links to `/Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving an asset

- **WHEN** a page links to `assets/pic.png`
- **THEN** the target is an asset at `assets/pic.png`

#### Scenario: Resolving a directory

- **WHEN** a page links to `Projects/`
- **THEN** the target is a directory at `Projects`

#### Scenario: Resolving a missing page

- **WHEN** a page links to `Missing.md`
- **THEN** the target is broken with a missing reason

### Requirement: External destinations

A destination with a URL scheme or a protocol-relative prefix SHALL be external
and SHALL NOT be resolved inside the vault.

#### Scenario: Resolving an HTTPS URL

- **WHEN** a link destination is `https://example.com`
- **THEN** the target is external

#### Scenario: Resolving a mail URL

- **WHEN** a link destination is `mailto:user@example.com`
- **THEN** the target is external

#### Scenario: Resolving a protocol-relative URL

- **WHEN** a link destination starts with `//`
- **THEN** the target is external

### Requirement: Path normalization and escape rejection

Resolution SHALL normalize `.` and `..` segments and SHALL reject any
destination that escapes the vault root. Percent-encoded path bytes SHALL be
decoded before normalization.

#### Scenario: Normalizing a parent segment

- **WHEN** a page at `Projects/Design/Notes` links to `../Roadmap.md`
- **THEN** the target is the page `Projects/Roadmap`

#### Scenario: Rejecting an escape

- **WHEN** a page at the vault root links to `../Outside.md`
- **THEN** the target is broken with an escape reason

#### Scenario: Decoding a percent-encoded path

- **WHEN** a page links to `Projects/Design%20Notes.md`
- **THEN** the decoded path is resolved before classification

### Requirement: Fragment and query preservation

Resolution SHALL preserve a destination's fragment and query suffix on the
target and SHALL keep them separate from the path used for classification.

#### Scenario: Preserving a fragment

- **WHEN** a page links to `Target.md#section`
- **THEN** the target is the page `Target` with fragment `section`

#### Scenario: Preserving a query

- **WHEN** a page links to `Target.md?mode=print`
- **THEN** the target is the page `Target` with query `mode=print`

### Requirement: Links debug command

`python -m cartapacio.debug links --vault PATH` SHALL print every page, its
managed Markdown links with resolved targets, raw HTML links as unmanaged, and
broken links with their reason. Output SHALL be deterministic and ordered by
page slug.

#### Scenario: Printing resolved links

- **WHEN** the command scans the links fixture
- **THEN** it prints relative and root links resolving to the same page

#### Scenario: Printing an external link

- **WHEN** a page links to `https://example.com`
- **THEN** the command prints an external target

#### Scenario: Printing a broken link

- **WHEN** a page links to `Missing.md`
- **THEN** the command prints a broken target with its reason

#### Scenario: Printing raw HTML

- **WHEN** a page contains `<a href="Target.md">`
- **THEN** the command prints the destination as unmanaged HTML

### Requirement: Page traversal in the vault tree

The vault tree SHALL expose an ordered traversal over every page entry,
including pages inside namespaces and nested sections. A page entry SHALL expose
whether it owns a namespace directory.

#### Scenario: Traversing namespace pages

- **WHEN** a vault contains `w.md` and `w/Child.md`
- **THEN** traversal yields both `w` and `w/Child`

#### Scenario: Identifying a namespace

- **WHEN** `w.md` has a sibling `w/` directory
- **THEN** the `w` entry reports that it owns a namespace
