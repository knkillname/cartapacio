# Proposal

## Why

The page state still shows a placeholder. The reader needs to render Markdown as
a readable wiki with GFM features, internal navigation, and a safe sandbox that
never executes page scripts or loads remote resources.

## What Changes

- Add a GTK-free Markdown renderer using `markdown-it-py` with GFM tables,
  strikethrough, linkify, code, and task lists.
- Add a WebKitGTK 6 preview widget with JavaScript and JavaScript markup
  disabled.
- Ship Adwaita-aligned CSS with system fonts, heading styles, code, tables,
  blockquotes, images, and a constrained content width.
- Add a strict CSP that blocks scripts, forms, remote images, and remote fonts.
- Support light, dark, and high-contrast appearance classes.
- Route internal links through the sidebar tree and history, external links to
  the default browser, and broken links to an `Adw.Toast`.
- Make Preview the default page view.

## Capabilities

### New Capabilities

- `page-preview`: Markdown rendering, sandbox policy, link behavior, and
  appearance adaptation for the reader.

### Modified Capabilities

- `app-shell`: the page state now hosts the preview instead of a placeholder.

## Impact

- New `cartapacio.preview_renderer` (GTK-free) and `cartapacio.preview_view`
  (WebKit) modules.
- `markdown-it-py` runtime dependency; `WebKit` pinned in bindings.
- `CartapacioWindow` gains a toast overlay, preview appearance tracking, and
  link dispatch.
- New unit and UI tests.
