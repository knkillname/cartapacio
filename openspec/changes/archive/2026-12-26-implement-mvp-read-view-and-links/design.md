# Design

## Context

Read view must render strict CommonMark body without a static title heading, using shared core parser/view-model and theme CSS tokens. Links share core classifier state/actions; images are served only via validated cartapacio-asset protocol; draft links open Edit without creating files. History is bounded to 50 entries with move remapping.

## Decisions

- `MarkdownNode.vue` recursively renders mdast nodes via `h`-free template branches with no `v-html`: headings as h1–h6, paragraphs, text, strong/em (CSS non-italic emphasis), inlineCode, fenced/indented code with syntax spans from core highlighter, blockquote, ordered/unordered lists, list items with task markers (`☒` pending/`☑` done, non-color shape + theme colors), links, images, thematic breaks, line breaks, and html literal text.
- `ReadView.vue` parses body with gated features from snapshot activeFeatures (tables/math enabled only when their renderers exist; baseline task lists always) and classifies all link/image destinations via `links:classify` before/while rendering. Link context exposes state map, activation handler, workspace asset URL builder; image fallback state handles missing/remote/broken/onerror by showing alt text. Read container exposes `role="document"`/`aria-label="Page content"` and heading data ordinal attributes for future TOC.
- Store navigation: `openContentPath()` resolves base path via core path helpers, reads page (with optional draftTitle), chooses Edit for drafts/created pages and Read otherwise, pushes to `NavigationHistory` unless back/forward; link activation dispatches core LinkAction to page/draft open, opener IPC, or broken-reason toast. Back/Forward use history; store exposes reactive availability refs.
- CSP adds `cartapacio-asset:` to img-src; no `http`/remote image loading. Service `readPage` records last page state for content/pending pages.

## Diagram

```mermaid
classDiagram
    class ReadView {
      +parseMarkdown()
      +classifyDestinations()
      +render()
    }
    class MarkdownNode {
      +node
      +context
      +renderBlock()
      +renderInline()
    }
    class NotebookStore {
      +openPage()
      +openContentPath()
      +activateLink()
      +goBack()
      +goForward()
    }
    class NavigationHistory
    class LinkClassifier
    MarkdownNode --> ReadView : context
    ReadView --> NotebookStore : classify/activate
    NotebookStore --> NavigationHistory
    NotebookStore --> LinkClassifier : host links:classify
```

Read rendering stays a pure projection of core AST and classification DTOs; navigation/link actions stay centralized in the store (SRP/DRY/KISS).

## Risks

- Raw HTML must never render executable markup: rendered as escaped text; Mermaid/Math renderers arrive later behind capabilities and sanitization.
- Image protocol URL encoding must preserve path segments while rejecting traversal; uses encoded segments bound to workspace id and hardened resolver.
- History entries for drafts/renamed pages remapped on rename/move in management change.
