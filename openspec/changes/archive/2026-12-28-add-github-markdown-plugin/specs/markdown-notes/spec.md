# Spec Delta

## MODIFIED Requirements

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
