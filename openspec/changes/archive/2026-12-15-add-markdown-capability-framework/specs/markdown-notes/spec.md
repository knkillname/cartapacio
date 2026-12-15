# Spec Delta

## MODIFIED Requirements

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
