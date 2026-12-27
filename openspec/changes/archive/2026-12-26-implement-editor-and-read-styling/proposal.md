# Proposal

## Why

Edit view must style supported CommonMark source in place using decorations from the shared source model while keeping all source characters editable, preserve undo/cursor across styling/theme refreshes, provide link cues with Ctrl+Click activation, and keep Read view typography/theme/syntax/block treatments polished and accessible.

## What Changes

- Extend core source model with syntax token ranges inside supported fenced code blocks, delimiter markup ranges, list/quote/task markers, nested code/link styling, and incomplete/unclosed fence guards while preserving exact offsets and links shape.
- Upgrade CodeMirror adapter with StateField decorations from the shared source model, line/mark decorations for all source roles, link classification broken underline cues, theme/CSS-variable styling, Ctrl+Click link activation via shared classification (broken links non-navigating), external replacement not added to undo history, and history resets on page/reload via editor reset token.
- Add editor styling stylesheet, Read-view block/typography/high-contrast polish, EditView link classification updates, and core/component tests for decoration roles, text preservation, link activation, undo/redo, theme refresh, and state stability.

No spec-level behavior changes (implements note-editor styling and reading-themes polish requirements).
