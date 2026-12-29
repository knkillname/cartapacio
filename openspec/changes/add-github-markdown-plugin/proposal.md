# Proposal

## Why

Cartapacio already supports several Markdown conveniences—tables, task lists, math, and Mermaid—but not the complete GitHub-style Markdown profile. GitHub constructs such as `> [!TIP]` alerts, footnotes, strikethrough, autolink literals, safe HTML, and emoji shortcodes currently fall back to plain text or plain blockquotes, which makes Markdown copied from GitHub or written for a personal wiki less useful.

## What Changes

- Add a new first-party, notebook-scoped plugin **`github-markdown`** (`GitHub Markdown`), enabled by default and localized in every shipped locale, whose enablement controls GitHub-style Markdown rendering in Read view.
- Support GitHub Flavored Markdown inline and block extensions in the active plugin profile: strikethrough, autolink literals, footnotes, GitHub alerts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), sanitized safe raw HTML, and offline emoji shortcodes.
- Compose with existing Markdown features: the existing `Tables` capability continues to control pipe tables, task-list rendering remains baseline, and LaTeX Math, Mermaid, TOC, links, images, and Page Information keep working unchanged.
- Preserve safe-by-default behavior: no script execution, event handlers, styles, forms, frames, media loads, remote emoji/images, or network fetches; sanitized HTML uses an explicit allowlist and autolinks use the existing external-opener allowlist. When the plugin is disabled or unavailable, existing Markdown fallback behavior and note bytes remain unchanged.
- Add live documentation examples, localization catalog entries for new interface labels (alert titles, footnote controls, plugin metadata), and automated core/component/E2E/security/scenario coverage.

## Capabilities

### New Capabilities

- `github-markdown`: GitHub-style Markdown profile including alerts, footnotes, strikethrough, autolink literals, sanitized safe HTML, offline emoji shortcodes, accessible/theme-aware rendering, and disabled fallback.

### Modified Capabilities

- `shell-plugins`: register the built-in notebook-scoped `github-markdown` plugin, enabled by default, with localized identity and immediate notebook override behavior.
- `markdown-notes`: allow the active GitHub Markdown plugin to extend document parsing while preserving strict CommonMark and plain-text fallback when disabled.
- `markdown-links`: treat active GFM autolink literals as interactive external links under the existing opener allowlist while keeping disabled/plain bare URLs non-interactive.
- `note-editor`: Read view renders active GitHub Markdown constructs and preserves raw Markdown source in Edit view, with existing fallback behavior when disabled.

## Impact

- Core: `src/core/features/registry.ts`, `src/core/document/` parser/model extensions and sanitizer, pure GitHub Markdown modules, i18n catalog entries, link classification/rewrite boundaries, and TSDoc/unit/contract tests.
- Renderer: `ReadView.vue`/`MarkdownNode.vue` and new alert/footnote/sanitized-HTML/emoji presentation paths, styles/themes, accessibility behavior, and component tests.
- Packaging/docs: `po/POTFILES`, `po/cartapacio.pot`, all five shipped `.po` catalogs, documentation notebook pages and live examples, README/docs references, and `openspec/coverage.yaml` scenario links.
- No change to note front matter formats, XDG persistence, network/security policy, or third-party runtime constraints.
