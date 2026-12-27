# Design

## Context

Core `buildSourceDocument`/`highlightCode` already existed from earlier OS items and CodeMirror basic adapter had line numbers/wrapping/history. OS-36 connects these into full source styling and interaction without rewriting buffer text.

## Decisions

- Core `buildSourceDocument` adds semantic ranges with priorities: headings/quote/code-block/thematic-break become line-level roles; markup delimiters (`#`, emphasis/strong/code/link markers, quote `>`, fences) get subdued `markup`; strong/emphasis/inline-code inner ranges; list/task markers; links label/destination; supported fenced code blocks add exact syntax token ranges from `highlightCode` (language allowlist), while unclosed fences/unclosed emphasis remain plain source.
- CodeMirror adapter stores a `StateField<DecorationSet>` capturing link states in a ref; it recomputes decorations on transactions that change the document or receive a link-states refresh effect without replacing document/cursor/undo history. Line roles map to `Decoration.line` at line starts; marks map to `cp-source-<tag>` classes; broken link ranges gain `cp-source-link-broken` class using `LinkResolution` state. `domEventHandlers.mousedown` only intercepts Ctrl/Meta+Click, locates link via `posAtDOM` fallback `posAtCoords`, blocks broken links without navigating, otherwise invokes shared `store.activateLink`; normal clicks fall through to CodeMirror cursor editing. External `setValue` uses `Transaction.addToHistory.of(false)`; notebook `editorResetToken` increments whenever editor content is reloaded from disk/page change so EditView recreates editor state and clears page-scoped undo history.
- EditView classifies current source links through `links:classify` (token-guarded stale responses) and calls `updateSource` effects; CSS classes/styles derive from active theme CSS variables (`--cp-ink`, `--cp-heading`, `--cp-link`, `--cp-link-broken`, syntax/code/task vars, monospace font) so theme/high-contrast/large-text changes restyle without touching editor state. Read styles add list marker secondary ink, deep heading weights, code/quote/rule treatments under theme variables.

## Diagram

```mermaid
classDiagram
    class SourceModel {
      +buildSourceDocument()
    }
    class CodeMirrorAdapter {
      +StateField decorationField
      +updateSource()
      +setValue()
      +domEventHandlers()
    }
    class EditView {
      +classifyLinks()
      +createEditor()
    }
    class ThemeCSS
    SourceModel --> CodeMirrorAdapter : ranges/links
    EditView --> CodeMirrorAdapter : create/update links
    EditView --> SourceModel : classify destinations
    CodeMirrorAdapter --> ThemeCSS : cp-source-* classes
```

Source parsing stays pure and shared; adapter owns decorations/history/link interception; CSS tokens own theming (SRP/DRY/KISS).

## Risks

- Overlapping nested mark decorations must remain valid in CodeMirror; decorations are sorted via `Decoration.set(..., true)` and block roles use line decorations rather than overlapping whole-range marks; tests mount real CodeMirror in happy-dom.
- Styling updates must never rebuild editor state or add history entries; `updateSource` dispatches effects only and document-change field updates preserve transactions; tests assert cursor/undo across refresh and external replacement is non-undoable.
