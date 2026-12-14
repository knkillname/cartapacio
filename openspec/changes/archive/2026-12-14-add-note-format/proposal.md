# Proposal

## Why

The notebook shell can display folders and notes, but Cartapacio needs a portable note format and strict Markdown parser before any note can be opened or edited. Keeping this logic in UI-independent modules lets the editor, links, journal, and task changes share one implementation. This is the second of four notebook-core changes.

## What Changes

- Define `.md` note files as UTF-8 Markdown bodies with YAML front matter delimited by `---` lines.
- Manage `title`, `created`, and `updated` metadata while preserving unrecognized YAML keys and values, including nested structures.
- Support plain `.md` files without front matter by deriving a title and timestamps from the file until the note is saved, and reject malformed front matter without modifying the file.
- Add atomic note save behavior that writes through a temporary file in the same folder.
- Parse note bodies with strict CommonMark rules into a UI-independent document model that supports standard Markdown constructs and never auto-links CamelCase text or bare URLs.
- Expose the note codec and Markdown parser from the core library with unit tests; no UI behavior changes in this change.

## Capabilities

### New Capabilities

- `markdown-notes`: The Markdown file and YAML front matter format, managed and preserved metadata rules, plain-file fallback, malformed-front-matter safety, and strict Markdown document parsing.

### Modified Capabilities

None.

## Impact

- Adds loosely versioned crates for CommonMark parsing, YAML front matter handling, timestamps, and errors to `Cargo.toml`.
- Adds `src/note.rs` and `src/markdown.rs` exposed through `src/lib.rs`, with unit tests for the format and parser.
- Documents the note format in README. No new system library or UI change is expected; this change adds no interface, so GNOME HIG presentation requirements apply to its UI consumers in later changes.

## Design Principles

### SOLID: format codec and parser own separate responsibilities

```mermaid
flowchart LR
    subgraph CORE["Core library (UI-independent)"]
        N[Note codec]
        Y[YAML front matter]
        M[Strict Markdown parser]
        D[Document model]
    end
    N --> Y
    M --> D
    N --> M
```

The note codec owns files, front matter, metadata, and timestamps. The Markdown parser owns body syntax and produces a neutral document model. Later UI, link, and task modules depend on these outputs without duplicating parsing logic.

### DRY: one decode/encode path and one Markdown parser

```mermaid
flowchart TD
    F[Note file] --> N[Note codec]
    N --> H[Front matter mapping and managed fields]
    N --> B[Markdown body]
    B --> P[Strict Markdown parser]
    P --> D[Document model]
    D --> C[Future preview, links, and tasks]
    H --> S[Serialize with preserved unknown fields]
    B --> S
    S --> W[Atomic note write]
```

Every future feature reads and saves notes through the same codec, and every future rendering feature consumes the same strict parser output.

### KISS: plain files and standard parsing libraries

```mermaid
flowchart TB
    NOTE[Plain .md file] --> PARSE[Parse YAML and Markdown]
    PARSE --> WRITE[Atomic temp-file write]
    PARSE --> MODEL[Simple document model]
```

The format stays compatible with ordinary text editors: YAML mappings plus standard CommonMark, with no custom markup syntax, database, or sidecar index.
