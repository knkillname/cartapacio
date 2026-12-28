# Proposal

## Why

The README now has a screenshot and clearer structure, but it still reads like plain prose. Adding tasteful emoji cues and didactic resources — a documentation map, a folder-to-wiki mapping table, GitHub alerts, and a small architecture diagram — will make the landing page friendlier for newcomers and easier to scan.

## What Changes

- Add consistent emojis to README headings, highlights, and documentation-map entries while keeping professional, readable English.
- Add a “start here” documentation map table, a folder/Markdown mapping table, a GitHub `[!TIP]` callout, and a compact Mermaid architecture flow diagram explaining how the local folder and app layers fit together.
- Keep all required installer commands, buttons/links, positioning, screenshot, changelog, and license contracts intact and update README contract tests for the enriched didactic structure.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is README presentation and documentation pedagogy only.

## Impact

- `README.md`, documentation contract test assertions, and `config/typedoc.json` (`ignoredHighlightLanguages: ["mermaid"]` so TypeDoc accepts the README Mermaid diagram without warnings); no application code, packaging, translations, or specs change.
