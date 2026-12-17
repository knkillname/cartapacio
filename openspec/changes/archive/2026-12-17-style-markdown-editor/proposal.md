# Proposal

## Why

The Read view renders Markdown with typographic and semantic styling, but Edit view is still an unstyled monospaced buffer. While editing long notes, users cannot visually distinguish headings, emphasis, links, or code blocks without switching to Read view, which interrupts the writing flow. Because the editor must remain raw, editable Markdown, styling should enhance the source view without hiding markers or changing note bytes.

## What Changes

- Add CommonMark source styling to the Edit view while keeping the buffer as raw Markdown: headings, strong, emphasis, code spans, fenced/indented code blocks, links, images, block quotes, lists, task markers, and thematic breaks receive visual cues without hiding or rewriting Markdown markers.
- Keep the editor in the active system monospace font at one stable size, dimming punctuation markers and distinguishing headings by weight and color instead of scale so line height does not shift while typing.
- Render emphasis with a true italic face when the active monospace family provides one, falling back to medium weight and secondary ink without synthesized oblique text.
- Style links with the theme link color and underline, dim their destinations, and open available link targets with `Ctrl+Click` while normal clicks continue to place the editing cursor.
- Style code spans and code blocks with the shared code surfaces and reuse the existing language tokenizer and semantic syntax palette for code blocks.
- Refresh editor styling on color theme, high-contrast, monospace font, and scale changes, preserving readable cues in high-contrast mode without relying on color alone.
- Restyle the editor as valid Markdown constructs appear while typing; incomplete markup stays plain text until the parser recognizes it.
- Keep the existing strict CommonMark baseline and task-list support; do not add new Markdown syntax such as underline.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: Adds requirements for Markdown source styling in Edit view, including token presentation, link activation with `Ctrl+Click`, theme/contrast adaptation, and live restyling of raw source.

## Impact

- UI-independent editor styling model and tests under `src/document/` that derive styled byte ranges from parsed source without changing note bytes.
- GTK adapter in `src/app/` that maps editor style roles to `GtkTextTag` instances, refreshes them with theme/font changes, and handles `Ctrl+Click` link activation in the editor.
- Existing `document::markdown` parsing and `document::syntax` tokenization reused; `document::syntax` may need source-offset mapping for full Markdown source ranges.
- `note-editor` specification updated; project documentation describing Markdown editing and themes refreshed during implementation.
