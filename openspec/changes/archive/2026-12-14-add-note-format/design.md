# Design

## Context

See `proposal.md` for motivation and `specs/markdown-notes/spec.md` for requirements. This change builds on `build-notebook-shell`, which introduced `src/lib.rs` and the `notebook` core module. The repository uses Rust 2024, strict Clippy lints, and `unsafe_code = "forbid"`. No note content is parsed or edited by the UI yet, so this change introduces no interface and GNOME HIG rules apply to the UI changes that consume these core modules.

## Goals / Non-Goals

**Goals:**

- Provide a single note codec for reading, writing, and atomically saving `.md` files with YAML front matter.
- Preserve unknown YAML metadata while managing title and timestamps.
- Provide a strict CommonMark document model through the core library for later preview, link, and task features.

**Non-Goals:**

- GTK widgets, sidebar title display, editor, preview rendering, or note management actions.
- GFM task lists, tables, footnotes, smart punctuation, or CamelCase automatic link syntax.
- Preserving YAML comments or original scalar quoting style on reserialization.
- File watching or incremental reloads.

## Decisions

### Dependencies

Add loosely versioned crates to `Cargo.toml`:

- `pulldown-cmark` for CommonMark parsing.
- `serde` and `serde_yaml_ng` for YAML mapping parsing/serialization.
- `chrono` for RFC 3339 timestamps.
- `thiserror` for concise note and parser error enums.

No new system libraries are required, so the devcontainer and dynamic linking contracts stay unchanged.

### Note codec (`src/note.rs`)

The codec recognizes front matter when a file begins with a `---` line and has a closing `---` line. It parses the YAML block into a mapping so unrecognized keys, nested values, and insertion order survive saving while only `title`, `created`, and `updated` are touched. Managed timestamps are stored as RFC 3339 strings; `created` is set on creation and preserved on later saves, while `updated` is refreshed on every save.

Parsing returns a `Note` value containing the managed metadata, the preserved YAML mapping, and the Markdown body. Serialization writes `---`, the YAML mapping, `---`, and the body. Plain files without front matter load with the file stem as title and filesystem timestamps (`created` from metadata creation time when available, otherwise modification time; `updated` from modification time); they are not rewritten until saved. Files starting with a `---` block whose YAML is invalid return a note error before any write.

File saving uses a temporary file in the same directory followed by a rename over the target, with temporary-file cleanup on error. This helper is reused by the editor and note management changes.

We chose a mapping-based YAML codec over typed structs so unknown fields survive. Reserializing may normalize comments and formatting in unknown fields, but keys and values are preserved; a lossless YAML library would add too much complexity for this change.

### Strict Markdown parser (`src/markdown.rs`)

Use `pulldown-cmark` with `Options::empty()` so only strict CommonMark is enabled. The parser converts the event stream into a UI-independent `Document` model of blocks (headings, paragraphs, lists, code blocks, blockquotes, thematic breaks) and inline spans (text, emphasis, strong, code spans, link labels with destinations). Link destinations are retained in the model for the later links change but are not activated here.

Because front matter is removed by the note codec, the parser receives only the body. There is no CamelCase or bare-URL scanning, so `SomePageName` and `https://example.com` outside Markdown syntax remain text. Later the task change can opt into task-list parsing through shared parser options, and the editor change can map this document model to GTK text tags.

### Tests

Unit tests in `src/note.rs` cover file layout, managed metadata, timestamp refresh, unknown nested fields, plain-file loading and saving, malformed YAML errors, and atomic save behavior using temporary files. Unit tests in `src/markdown.rs` cover standard block and inline constructs, link destinations, and CamelCase/bare-URL plain text. Tests run with `cargo test` without a display.

## Risks / Trade-offs

- [YAML reserialization may remove comments or change formatting in unknown fields] → Verify key/value preservation including nested structures in tests and document the limitation.
- [Filesystem creation time may be unavailable on some filesystems] → Fall back to modification time for `created` on plain files and keep the value stable after the first save.
- [Strict CommonMark omits GFM features some users expect] → Keep the base parser strict and let later task-specific changes enable only the extensions they specify.
- [Malformed front matter could block editing one note] → Return a per-note error without writing so the file can be repaired manually and other notes stay usable.
