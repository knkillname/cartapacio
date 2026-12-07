# Spec Delta

## ADDED Requirements

### Requirement: Rewrite mapped page destinations

The rewriter SHALL replace a managed link destination when its resolved page is
present in the target map. It SHALL resolve the old destination from the old
source page and SHALL compute the new destination from the new source page.

#### Scenario: Rewriting a sibling page link

- **WHEN** `[Target](Target.md)` resolves to a page renamed to `Renamed`
- **THEN** the link becomes `[Target](Renamed.md)`

#### Scenario: Rewriting a root link

- **WHEN** `[Target](/Target.md)` resolves to a page renamed to `Renamed`
- **THEN** the link becomes `[Target](/Renamed.md)`

#### Scenario: Rewriting a relative link after moving the source

- **WHEN** a page moves from `Nested/Child` to `Other/Child` and links to a page renamed from `Target` to `Renamed`
- **THEN** its `../Target.md` link becomes `../Renamed.md`

#### Scenario: Preserving an extensionless page link

- **WHEN** `[Target](Target)` resolves to a page renamed to `Renamed`
- **THEN** the link becomes `[Target](Renamed)` without an extension

### Requirement: Rewrite mapped asset and directory destinations

The rewriter SHALL replace a managed destination when its resolved asset or
directory is present in the target map.

#### Scenario: Rewriting an image asset

- **WHEN** `![Picture](assets/pic.png)` points at an asset moved to `assets/new.png`
- **THEN** the link becomes `![Picture](assets/new.png)`

#### Scenario: Rewriting a directory link

- **WHEN** `[Projects](Projects/)` points at a directory moved to `Archive`
- **THEN** the link becomes `[Projects](Archive/)`

### Requirement: Preserve destination style and metadata

Rewriting SHALL preserve relative-versus-root style, fragments, query suffixes,
titles, link text, image markers, angle brackets, and every byte outside the
destination span.

#### Scenario: Preserving a fragment and title

- **WHEN** `[Titled](Target.md#part "Title")` is rewritten
- **THEN** only `Target.md` changes and the fragment and title remain

#### Scenario: Preserving a query suffix

- **WHEN** `[Target](Target.md?mode=print)` is rewritten
- **THEN** the query suffix remains after the new destination

#### Scenario: Preserving CRLF bytes

- **WHEN** a destination is rewritten in a CRLF document
- **THEN** every CRLF outside the destination remains unchanged

#### Scenario: Preserving angle brackets

- **WHEN** `[Target](<Target.md>)` is rewritten
- **THEN** the result is `[Target](<Renamed.md>)`

### Requirement: Rewrite reference definitions once

The rewriter SHALL rewrite the destination of a reference definition once and
SHALL NOT duplicate or rewrite reference usages.

#### Scenario: Rewriting a definition

- **WHEN** `[target]: Target.md` is used by two references and `Target` is renamed
- **THEN** the definition destination changes once and both usages are left alone

### Requirement: Leave unmanaged and unresolved links unchanged

The rewriter SHALL leave broken, external, and unmapped destinations unchanged.
It SHALL report raw HTML occurrences as unmanaged and SHALL NOT rewrite them.

#### Scenario: Leaving a broken link

- **WHEN** `[Missing](Missing.md)` does not resolve
- **THEN** the link bytes remain unchanged

#### Scenario: Leaving an external link

- **WHEN** `[External](https://example.com)` is scanned
- **THEN** the link bytes remain unchanged

#### Scenario: Reporting raw HTML

- **WHEN** `<a href="Target.md">` appears in the document
- **THEN** the occurrence is reported as unmanaged and its bytes remain unchanged

### Requirement: Rewrite one document only

The rewriter SHALL operate on the document it is given and SHALL NOT read or
write the filesystem. Rewriting a non-page Markdown asset SHALL be the caller's
decision and SHALL NOT happen implicitly.

#### Scenario: Returning a rewritten document

- **WHEN** a page document is rewritten
- **THEN** the result contains the rewritten text and a report of changed and unmanaged links

## MODIFIED Requirements

### Requirement: GTK-free boundary

The link occurrence model, scanner, resolver, and rewriter SHALL not import GTK
or Adwaita and SHALL run without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** the link modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`
