# Proposal

## Why

Rename and move operations must update Markdown links without reserializing a
page, because reserialization would lose comments, formatting, and unknown
syntax. Cartapacio first needs to find every link destination with its exact
source span so later changes can resolve and rewrite only the bytes that must
change.

## What Changes

- Add the `MarkdownLinkScanner` port and a conservative source-span adapter.
- Add `LinkOccurrence` value objects carrying the destination, its exact span,
  style, kind, fragment, title, raw form, and reference labels.
- Recognise inline links, images, and reference definitions; associate
  definitions with the reference labels that use them.
- Skip fenced code, indented code, inline code spans, and HTML comments.
- Report raw HTML anchors and images as unmanaged occurrences instead of
  treating them as rewritable Markdown links.
- Add destination splicing that changes only the destination bytes.
- Add golden tests over the checked-in `links` fixture and tricky Markdown.

## Capabilities

### New Capabilities

- `markdown-links`: finding link destinations with exact source spans, masking
  non-link Markdown regions, and distinguishing managed Markdown links from
  unmanaged raw HTML.

### Modified Capabilities

None.

## Impact

- New domain value objects and a scanner port.
- New infrastructure adapter with no GTK dependency.
- New domain and golden integration tests.
- No dependency on a Markdown parser or renderer for this change.
- No changes to page, vault, or repository contracts.
