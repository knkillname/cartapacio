# Design

## Context

The proposal motivates the change; see `proposal.md - Why`. Edit view currently uses a plain `gtk::TextView` created by `src/app/widgets.rs` with `set_monospace(true)` and no text tags, while Read view already has a complete Markdown presentation pipeline: strict `CommonMark` parsing in `src/document/markdown.rs`, semantic syntax tokenization in `src/document/syntax/mod.rs`, declarative preview runs, theme roles in `src/theme/`, and GTK tag styling in `src/app/style.rs` and `src/app/read_view/`.

Constraints that shape the design:

- Edit view must remain a raw Markdown buffer: every character, marker, and offset is editable and saves unchanged.
- UI-independent logic belongs under `src/document/` and must not use GTK; GTK adaptation belongs under `src/app/`.
- Existing parsing options, syntax languages, theme palette, link classification, and link-opening paths must be reused rather than duplicated.
- Every Rust source file must stay within 1000 lines; `src/app/style.rs` is already large and should be split while extracting shared theme resolution.
- Strict `CommonMark` plus existing task-list support is the editor syntax baseline; capability-specific embedded elements and new syntax such as underline are out of scope.

## Goals / Non-Goals

**Goals:**

- Produce a pure, testable source-styling model from raw Markdown bytes using parser event ranges and existing syntax token spans.
- Apply that model to the GTK editor buffer with semantic tags that follow theme, contrast, font, and scale changes without mutating text or editing state.
- Reuse Read-view link resolution for `Ctrl+Click` activation and broken-link cues.
- Keep the editor typography monoespaced at one stable size, with true italic/oblique only when the active monospace family provides a non-synthesized face.

**Non-Goals:**

- WYSIWYG rendering, hiding Markdown markers, soft wrapping changes, or changing line height per construct.
- Adding Markdown extensions, underline syntax, capability widgets inside Edit view, or restyling math/mermaid source specially.
- Incremental parsing, a new language grammar engine, or new third-party dependencies.
- Changing save, autosave, dirty tracking, undo/redo, Read view rendering, or note serialization behavior.

## Decisions

### 1. Pure source presentation model in `src/document/source/`

Add a UI-independent `document::source` module that turns raw Markdown into non-overlapping `SourceRun` ranges with semantic `SourceTag` sets and a `SourceLink` index:

```rust
pub struct SourceDocument {
    pub runs: Vec<SourceRun>,
    pub links: Vec<SourceLink>,
}

pub struct SourceRun {
    pub start: usize, // UTF-8 byte offset in the raw body
    pub end: usize,
    pub tags: Vec<SourceTag>,
}
```

`SourceTag` represents only presentation roles: heading level, subdued marker, strong, emphasis, code span/block, `SyntaxRole`, link label/destination, broken link state, block quote, list marker, task marker state, and thematic break. Link destinations target strings and their resolved `LinkState` live in `SourceLink`; the model accepts the existing `document::preview::LinkStateProvider` so the page passes the same resolver closure to the editor and the preview.

The builder walks `pulldown_cmark::Parser::new_ext(body, markdown_options()).into_offset_iter()` once. Each construct's event range is its full source envelope, while child text events give content ranges; marker ranges are computed as the envelope portions not covered by content, avoiding hard-coded delimiter spellings and handling `*`/`_`, variable-length backtick fences, headings, quote/list prefixes, links, and nested constructs uniformly. Code block content uses `document::syntax::highlight(language, code)` and shifts returned byte offsets into source coordinates. Overlapping semantic spans are split at all boundaries into runs carrying their active tag set, so the GTK layer gets deterministic, non-overlapping ranges and can combine tags predictably. Incomplete markup naturally yields no enclosing parse event, so it stays plain until valid.

Alternatives considered:

- Extending `Document`/`Inline` with ranges for every node: ripples through preview, headings, tasks, and all tests for no gain. A dedicated source walker keeps Read view's tree untouched.
- Regex-based highlighter for the editor: duplicates CommonMark parsing rules and breaks on nesting/escaping. The parser is the single source of truth.
- Styling markers by searching delimiter strings: fragile for nested and variable delimiters. Envelope-minus-content derives them from parser offsets.

### 2. GTK adapter and tag application in `src/app/editor/`

Create an `app::editor` adapter with a style mapper, a link controller, and tests. The adapter owns a fixed set of managed `GtkTextTag`s on the editor buffer (one per semantic role, plus combined priority rules for markers and surfaces). It converts source byte ranges to GTK character offsets in one linear pass over the source (never per-span from the start), removes only managed tags, and reapplies them. It never calls `set_text` during styling, so buffer content, undo history, cursor, selection, and scroll position remain intact.

Tag priority is fixed so subdued marker ink wins over heading/link/syntax ink, while surfaces remain independent. Code block tags use paragraph background/full-line ranges derived from code-block source lines so fenced and indented blocks get a continuous surface; fences remain subdued via the marker tag. Code span tags use full-height inline backgrounds. Syntax token colors come from the existing `ReadPalette.syntax` roles, reusing the same palette as Read view.

Restyling is coalesced: a buffer `changed` handler schedules one `glib::idle_add_local_once` pass guarded by a scheduled flag, which reads the current text and link states, builds `SourceDocument`, and applies tags. Multiple keystrokes before idle produce one parse. Note loading (`set_editor_text`) triggers the same path without special-casing. If profiling ever shows lag on very large notes, a short debounce can be added behind the same scheduler without changing the model or adapter API.

Alternatives considered:

- Re-rendering by replacing buffer text with attributed segments: loses cursor/selection and corrupts undo/editing semantics; rejected.
- Incremental reparse by dirty region: complex for little benefit on note-sized documents; KISS favors idle coalescing of a full parse.

### 3. Typography and emphasis policy

The editor remains monospaced at the system monospace family and baseline size for all constructs. Headings use weight plus heading palette color with subdued `#` markers; strong uses bold; markers and destinations use secondary ink. This keeps line height and wrapping stable while typing.

A resolved `EditorStyle` checks the active monospace family's faces for a non-synthesized `Italic` or designed `Oblique` face (same font-map probe pattern used for semibold in `src/app/style.rs`). When present, emphasis uses that face; when absent, emphasis falls back to medium weight plus secondary ink, identical to the Read-view non-oblique policy. The availability decision is a pure helper so fallback behavior is unit-tested without depending on installed fonts. Read view keeps its existing no-italic policy; the policies differ intentionally by view.

### 4. Shared theme resolution and style refresh

Extract GTK color/font resolution from `src/app/style.rs` into `src/app/style/` (for example `palette.rs` for system color resolution and font probes, `mod.rs` for Read-view style) and have `app::editor::style` build `EditorStyle` from the same `ReadPalette`, monospace family, scale, and high-contrast flag. This keeps both views consistent on theme changes and keeps files under the line limit.

Presentation-change callbacks in `src/app/connections.rs` refresh editor tags in addition to re-rendering Read view when appropriate. Refreshing removes/reapplies tags only, preserving editing state. In high contrast, the palette flattens semantic colors; the editor relies on weight for headings/strong, underline/error underline for links, raw visible Markdown markers, and (when code surfaces collapse) an underline cue for code spans/blocks so code remains distinguishable without color alone.

### 5. Shared link resolution and `Ctrl+Click`

The page's existing link resolver closure (`classify_link` + `LinkPresentation` to `LinkState`) is built once and passed to both preview rendering and editor source styling. `SourceLink` entries hold byte ranges, destinations, and resolved states; `app::editor::links` installs a capture-phase click controller on the editor view. When `Ctrl` is held and the pointer hits a valid link range, it claims the event and calls the same link-opening path used by Read view. Broken links expose the error/wavy underline cue and do not navigate; clicks without `Ctrl`, or clicks outside links, proceed untouched so the cursor is placed for editing. Link hit-testing and navigation are shared with Read view's link module rather than duplicated.

### 6. SOLID, DRY, and KISS structure

```mermaid
classDiagram
    direction LR
    class SourceDocument {
      +Vec~SourceRun~ runs
      +Vec~SourceLink~ links
    }
    class SourceRun {
      +usize start
      +usize end
      +Vec~SourceTag~ tags
    }
    class SourceLink {
      +usize start
      +usize end
      +String destination
      +LinkState state
    }
    class SourceBuilder {
      <<pure function>>
      +build_source_document(body, link_states) SourceDocument
    }
    class MarkdownOptions {
      <<existing>>
      +markdown_options()
    }
    class SyntaxHighlighter {
      <<existing>>
      +highlight(language, code) Vec~SyntaxSpan~
    }
    class LinkStateProvider {
      <<existing trait>>
      +link_state(destination) LinkState
    }
    class SharedPaletteAdapter {
      <<shared GTK adapter>>
      +resolve(view, theme) ReadPalette
      +monospace_face_supports_italic(view, family) bool
    }
    class EditorStyle {
      +ReadPalette palette
      +String monospace_family
      +apply_to_buffer(buffer, document)
    }
    class ReadViewStyle {
      <<existing, refactored>>
      +apply_to_view(view)
      +configure_tag(tag, preview_tag)
    }
    class EditorLinkController {
      +on_click(position, modifiers)
    }
    class SharedLinkResolver {
      +resolve(destination) LinkState
      +open(destination)
    }
    SourceBuilder ..> MarkdownOptions : reuses options
    SourceBuilder ..> SyntaxHighlighter : reuses tokens
    SourceBuilder ..> LinkStateProvider : resolves states
    SourceBuilder --> SourceDocument
    SourceDocument --> SourceRun
    SourceDocument --> SourceLink
    EditorStyle --> SourceDocument : consumes
    EditorStyle ..> SharedPaletteAdapter : reads palette and faces
    ReadViewStyle ..> SharedPaletteAdapter : reads palette and faces
    EditorLinkController --> SourceDocument : looks up links
    EditorLinkController ..> SharedLinkResolver : delegates activation
```

The class diagram reflects the intended responsibilities:

- **Single responsibility / SRP**: `document::source` computes presentation spans with no GTK; `app::editor::style` maps them to GTK tags; `app::editor::links` handles pointer activation; shared palette/link helpers own cross-view policy.
- **Open/closed and substitution / OCP + LSP**: presentation roles are data (`SourceTag`), and a centralized tag mapper maps roles to styles without branching in the parser; the existing `LinkStateProvider` contract is used interchangeably by preview and source styling.
- **DRY**: one Markdown options function, one syntax tokenizer, one semantic palette, one link classifier/opener, and one GTK palette adapter resolve both views; no parallel delimiter/conversion tables.
- **KISS**: a stateless full-parse function plus idle coalescing and tag reapplication; no marker hiding, no incremental parser, no buffer rewriting.

The interaction flow for editing and theme updates:

```mermaid
sequenceDiagram
    actor User
    participant Buffer as GtkTextBuffer
    participant Scheduler as Idle restyle scheduler
    participant Doc as document::source
    participant Style as app::editor::style
    participant View as GtkTextView
    User->>Buffer: Types Markdown
    Buffer->>Scheduler: changed
    Scheduler->>Doc: build_source_document(text, link states)
    Doc-->>Scheduler: SourceDocument (runs, links)
    Scheduler->>Style: apply_to_buffer(buffer, document)
    Style->>View: remove managed tags, apply run tags
    Note over View: Text, undo, cursor, selection, scroll stay unchanged
    User->>User: Change theme, contrast, font, or scale
    User->>Style: presentation refresh callback
    Style->>Doc: rebuild with current link states
    Style->>View: reapply tags with resolved palette and faces
```

## Risks / Trade-offs

- **Reparse cost on large notes** -> Parse on idle with coalescing; full parse of note-sized documents is cheap; keep scheduler isolated so a debounce can be added without changing the model.
- **Tag application disturbing editing state** -> Never replace buffer text while styling; remove/reapply managed tags only; preserve and verify cursor, selection, and scroll in GTK tests and manual verification.
- **UTF-8 and offset conversion errors** -> Keep byte ranges in the core model, convert once linearly to GTK character offsets, clamp against current text length, and add tests for multibyte text, CRLF, nested emphasis, task lists, and code fences.
- **Paragraph backgrounds bleeding beyond code blocks** -> Apply block tags to complete source lines of code blocks only; verify fenced and indented blocks, including adjacent paragraphs.
- **Font probe reporting synthetic faces** -> Probe `pango::FontFace` non-synthesized italic/designed oblique availability; keep pure fallback selection tested and provide manual verification with monospace fonts lacking italics.
- **`Ctrl+Click` interfering with normal selection/editing** -> Use a capture-phase controller that claims only `Ctrl` + pointer over a link; normal clicks pass through; verify broken-link `Ctrl+Click` is a no-op.
- **Highlight contrast in high contrast mode** -> Palette flattening plus non-color cues (weight, underline, error underline, visible Markdown markers) keeps roles distinguishable; verify with high-contrast system setting.
- **Line-count limit when adding style code** -> Split `src/app/style.rs` into a small directory module and keep editor adapter files focused and tested.

## Migration Plan

No persisted data, file format, or storage migration is needed: source styling is ephemeral GTK text tags derived from existing note bytes. Rollback is simply reverting the code and the `note-editor` delta spec; notes remain unchanged throughout. No feature flag is required.
