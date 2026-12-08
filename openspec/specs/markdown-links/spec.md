# markdown-links Specification

## Purpose

Find link destinations in Markdown with exact source spans so Cartapacio can resolve and rewrite links without reserializing a page.

## Requirements

### Requirement: Link occurrence data

The scanner SHALL return one occurrence for every managed link destination,
carrying the destination text, its exact start and end offsets, the raw source
form, the style, the kind, the fragment, the title, any reference labels, and
the rendered link text when the source provides one. The span SHALL cover only
the destination text, excluding angle brackets, titles, and surrounding
Markdown. An occurrence without visible text MAY leave the text empty.

#### Scenario: Reporting an inline link

- **WHEN** `[Target](Target.md)` is scanned
- **THEN** one inline link occurrence reports destination `Target.md`, text
  `Target`, and a span covering exactly the destination bytes

#### Scenario: Reporting a fragment and title

- **WHEN** `[Titled](Target.md#part "Target title")` is scanned
- **THEN** the occurrence reports fragment `part`, title `Target title`, and a
  destination span covering `Target.md#part`

#### Scenario: Reporting an image

- **WHEN** `![Picture](assets/pic.png)` is scanned
- **THEN** one image occurrence reports destination `assets/pic.png`

#### Scenario: Excluding angle brackets

- **WHEN** `[Target](<Target.md>)` is scanned
- **THEN** the destination span covers `Target.md` without `<` or `>`

### Requirement: Reference definitions and labels

The scanner SHALL recognise reference definitions and SHALL associate each definition with every reference label that uses it. Labels SHALL be compared case-insensitively with collapsed whitespace. A definition without a use SHALL still be reported.

#### Scenario: Reporting a reference definition

- **WHEN** `[target]: Target.md "Target title"` is scanned
- **THEN** a reference occurrence reports destination `Target.md`, title `Target title`, and label `target`

#### Scenario: Associating a full reference

- **WHEN** a document contains `[Reference][target]` and `[target]: Target.md`
- **THEN** the definition occurrence includes `target` in its labels

#### Scenario: Associating a collapsed reference

- **WHEN** a document contains `[Collapsed][]` and `[collapsed]: Nested/Child.md`
- **THEN** the definition occurrence includes `collapsed` in its labels

#### Scenario: Keeping an unused definition

- **WHEN** a definition has no matching reference use
- **THEN** the definition is still reported

### Requirement: Masked Markdown regions

The scanner SHALL ignore apparent links inside fenced code blocks, indented code blocks, inline code spans, and HTML comments.

#### Scenario: Ignoring a fenced code block

- **WHEN** `[Hidden](Hidden.md)` appears inside a fenced code block
- **THEN** no occurrence is reported for it

#### Scenario: Ignoring an inline code span

- **WHEN** `` `[Hidden](Hidden.md)` `` is scanned
- **THEN** no occurrence is reported for it

#### Scenario: Ignoring an indented code block

- **WHEN** `[Hidden](Hidden.md)` is indented as a code block
- **THEN** no occurrence is reported for it

#### Scenario: Ignoring an HTML comment

- **WHEN** `[Hidden](Hidden.md)` appears inside `<!-- ... -->`
- **THEN** no occurrence is reported for it

### Requirement: Unmanaged raw HTML

The scanner SHALL report `<a href="...">` and `<img src="...">` destinations as unmanaged HTML occurrences. Raw HTML occurrences SHALL identify the destination span and SHALL be distinguishable from managed Markdown links.

#### Scenario: Reporting a raw anchor

- **WHEN** `<a href="Target.md">Raw link</a>` is scanned
- **THEN** an HTML link occurrence reports destination `Target.md`

#### Scenario: Reporting a raw image

- **WHEN** `<img src="assets/pic.png" alt="Raw image">` is scanned
- **THEN** an HTML image occurrence reports destination `assets/pic.png`

#### Scenario: Marking raw HTML as unmanaged

- **WHEN** a raw HTML occurrence is inspected
- **THEN** it reports that it is not a managed Markdown link

### Requirement: Destination splicing

Replacing an occurrence destination SHALL change only the destination bytes and SHALL preserve every byte before and after the span, including titles, angle brackets, line endings, and surrounding text.

#### Scenario: Splicing an inline destination

- **WHEN** the destination of `[Target](Old.md "Title")` is replaced with `New.md`
- **THEN** the result is `[Target](New.md "Title")` with the title unchanged

#### Scenario: Splicing a CRLF document

- **WHEN** a destination is spliced in a CRLF document
- **THEN** every CRLF outside the destination span remains unchanged

### Requirement: GTK-free boundary

The link occurrence model, scanner, resolver, and rewriter SHALL not import GTK
or Adwaita and SHALL run without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** the link modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`

### Requirement: Link target classification

Resolving a destination SHALL classify it as a page, asset, directory,
external URL, or broken link. Real pages, assets, and directories SHALL be
matched before page aliases. A page alias SHALL match case-insensitively and SHALL
allow an optional `.md` suffix. A page target SHALL expose its slug, an internal
target SHALL expose its vault path, and a broken target SHALL expose a typed
reason.

#### Scenario: Resolving a relative page

- **WHEN** a page at `Nested/Child` links to `../Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving a root page

- **WHEN** a page links to `/Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving an alias

- **WHEN** no real page matches `start` and a page declares the alias `Start`
- **THEN** the target is the page that owns the alias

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
