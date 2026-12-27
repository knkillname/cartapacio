# Design

## Context

Files must remain interoperable with Cartapacio notes: UTF-8 YAML front matter, exact `mime: application/x-cartapacio-note`, RFC 3339 timestamps, preserved unknown keys, string tags only, and atomic-baseline conflict classification. Read view parsing must stay strict CommonMark with selective extensions.

## Decisions

- Use `yaml` Document API for metadata preservation and stable managed-field output; validate managed fields strictly. Header inspection is pure over a bounded string slice supplied by adapters.
- Use `mdast-util-from-markdown`/micromark with baseline GFM task-list extension only; enable table and math micromark/mdast extensions only when the corresponding capability is active. Do not use full GFM (avoids autolink literals/strikethrough).
- Keep mdast source positions for headings/links/tasks/rewrite. Source decoration model walks mdast ranges and adds marker ranges without modifying text.
- Syntax tokenizer is UI-independent and preserves concatenated source bytes; unknown languages yield no tokens.

## Diagram

```mermaid
classDiagram
    class NoteCodec {
      +parseNote()
      +serializeNote()
      +inspectNoteHeader()
      +classifySaveConflict()
      +getTags()
      +setTags()
    }
    class MarkdownModel {
      +parseMarkdown(body, features)
      +collectHeadings()
      +extractLinks()
      +extractTaskMarkers()
    }
    class SourceModel {
      +buildSourceDocument(body)
    }
    class SyntaxModel {
      +highlightCode(code, language)
    }
    MarkdownModel --> NoteCodec : parses body
    SourceModel --> MarkdownModel
    SyntaxModel --> SourceModel
```

Pure functions keep format, parse, and presentation models independent and directly testable in Node and Web Workers (SOLID/DRY/KISS).

## Risks

- YAML serializer quoting/order differs from Rust serde_yaml_ng; semantics/round-trip are verified, not irrelevant cosmetic ordering.
- mdast math/table extension wiring differs by package version; unit tests lock behavior.
