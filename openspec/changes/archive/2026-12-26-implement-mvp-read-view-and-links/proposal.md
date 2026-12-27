# Proposal

## Why

The MVP must render existing pages as Read view by default, show task markers and local images safely, classify links as available or broken with non-color cues, activate internal/external/asset/draft links through the shared rules, and record Back/Forward navigation history.

## What Changes

- Implement Vue Read view Markdown renderer over the shared mdast model: headings, paragraphs, emphasis/strong (non-italic), inline/block code with lossless syntax roles, lists/task markers (cross/check), blockquotes, thematic rules, links with underline/broken wavy cue and tooltips, safe local images through the hardened asset protocol with fallback text (no remote fetches), raw HTML as text.
- Extend notebook store with link classification/activation, missing/pending draft opening from link labels, browser-history NavigationHistory back/forward state and remapping hook, global shortcut handling for history/open/new.
- Add Back/Forward header controls with accessible names/tooltips; update CSP img-src for the validated asset protocol; add component/store tests and service last-page touch.

No spec-level behavior changes (implements adapted specs).
