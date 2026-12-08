# Design

## Context

See `proposal.md`. The page header already parses the required YAML fields but
does not expose optional metadata. The plugin kernel has heading decorators but
no way to add generated page furniture after headings are known. The renderer
already collects headings while applying heading decorators.

## Goals / Non-Goals

**Goals:**

- One opt-in switch in existing front matter.
- Stable anchors and a generated nav that matches rendered headings.
- No change to the Markdown body or editor text.
- Keyboard and screen-reader support.

**Non-Goals:**

- Per-section mini-TOCs.
- A floating or sticky sidebar TOC.
- Editing front matter through the UI.
- Numbering headings or sections.

## Decisions

### 1. Expose `toc` on the page header

`PageHeader` gains `toc: bool | None`. The parser reads the key leniently: only a
real boolean enables or disables it, and any other value behaves as absent. This
keeps a typo from blocking a page before the broader semantic-page-data change.

### 2. Collect headings and anchors in the renderer

The renderer already walks heading-open tokens. It computes a stable anchor from
the heading text, deduplicates with a numeric suffix, and passes the anchor to
heading decorators in `Heading.anchor`. It collects the final headings in the
Markdown environment. The TOC plugin's heading decorator adds the `id`
attribute only when `toc_requested` is true.

### 3. Add a document decorator contribution

`DocumentDecorator` receives the rendered content and a `PluginContext` that now
carries `toc_requested` and the collected headings. The TOC decorator returns
the content with a `<nav>` prepended. The renderer applies document decorators
after token processing and before wrapping the page. The Markdown body is never
modified.

Alternative: a panel or separate GTK widget. Rejected because the TOC belongs in
the reading flow and must link to heading anchors.

### 4. Flat list with level classes

The TOC uses a single `<ol>` with `toc-level-N` classes for indentation. This
avoids invalid nesting when heading levels jump and still reflects heading
levels. A skip link targets the main content, and the nav is labelled with
`aria-labelledby`.

## Risks / Trade-offs

- [Duplicate or empty headings create bad anchors] → Fall back to `section-N`
  and add numeric suffixes.
- [The TOC gets out of sync with rendered headings] → Build both from the same
  collected heading list.
- [A plugin document decorator breaks the page] → Run decorators through the
  host failure boundary and keep the previous HTML.
- [The plugin is active but the page did not opt in] → Return the content
  unchanged.
- [Invalid front-matter values block a page] → Treat non-boolean `toc` as absent.
