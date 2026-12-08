# Proposal

## Why

Long pages are hard to scan without a contents list. A generated TOC from
standard headings gives readers navigation without adding `[[...]]` or template
syntax, and the opt-in front-matter switch keeps short pages quiet.

## What Changes

- Parse an optional `toc` boolean from existing YAML front matter.
- Add a built-in table-of-contents plugin.
- Generate stable, unique anchors for rendered headings when the TOC is active.
- Render a navigation landmark with a skip link and keyboard-reachable links
  only when `toc: true`.
- Add a document-decorator contribution so a plugin can add the generated TOC
  outside the page body source.
- Keep the TOC out of the Markdown body and out of the editor text.

## Capabilities

### New Capabilities

- `table-of-contents`: The opt-in front-matter switch, generated navigation,
  stable anchors, duplicate handling, accessibility, and out-of-source behavior.

### Modified Capabilities

- `plugin-system`: The syntax-neutral contribution list now includes document
  decorators for generated page furniture such as the TOC.

## Impact

- `src/cartapacio/domain/pages/header.py`: read the optional `toc` boolean.
- `src/cartapacio/plugins/toc.py`: heading and document decorators.
- `src/cartapacio/plugins/api.py` and `host.py`: document-decorator contribution.
- `src/cartapacio/preview/renderer.py`, `view.py`, and `window.py`: pass the
  front-matter switch and render the generated TOC.
- Tests and documentation.
- No new dependency.
