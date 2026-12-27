# Design

## Context

Core Markdown parsing already gates GFM tables via `MarkdownFeatures.tables` and collects headings with document-order ordinals. App state storage already persists `toc_open`; OS-33 wires the renderer store/panel/IPC and heading focus markers.

## Decisions

- `useTocStore` computes entries only in Read view (content page surface) when `toc` is active, filtering empty-text headings and preserving ordinal/level. `tocOpen` is the persisted user preference; `panelVisible` is available && `tocOpen`, so entering Edit/Resources/Tasks, disabling capability, or pages without headings transiently hide panel/toggle without changing `tocOpen`. F9 calls `toggleIfAvailable`, making it inert when unavailable.
- IPC handlers `app:get-toc-open`/`app:set-toc-open` read/write shared AppState `tocOpen` immediately; renderer initializes before/around notebook load and defaults true on errors. Header toggle uses accessible name `Table of Contents`, tooltip containing `(F9)`, and `aria-pressed` bound to persisted visibility; AppShell contents slot renders `TocPanel` only when `tocOpen && panelVisible`.
- `ReadView` annotates the mdast tree with sequential heading ordinals matching `collectHeadings` so duplicate headings get distinct `data-heading-ordinal`/`id` and focusable headings; `TocPanel` entries expose `${text}, level ${level}` accessible labels, indented by level, and activate `toc.navigate(ordinal)` which scrolls/focuses the matching Read heading without navigation/history changes.
- Table nodes render through `MarkdownNode` inside `.cp-table-wrap` with overflow-x auto and semantic `table`/`thead`/`th scope=col`/`tbody`/`td`, retaining recursive inline Markdown; disabling `tables` leaves pipe syntax as ordinary paragraph text. CSS retains independent `.cp-contents` scrolling and existing ≤900px overlay/≤720px sidebar rules.

## Diagram

```mermaid
classDiagram
    class TocStore {
      +tocOpen
      +entries
      +available
      +panelVisible
      +initialize()
      +toggle()
      +navigate()
    }
    class TocPanel
    class ReadView
    class App
    class TocHandlers {
      +app:get-toc-open
      +app:set-toc-open
    }
    TocPanel --> TocStore
    App --> TocPanel
    App --> TocStore
    TocStore --> TocHandlers : IPC
    TocPanel --> ReadView : focus heading ordinal
```

TOC visibility has one persisted preference and one derived availability rule; heading ordinals remain shared with the renderer AST so navigation stays deterministic (SRP/DRY/KISS).

## Risks

- Empty or duplicate headings could drift ordinals; annotating the same parsed tree with sequential ordinals matching `collectHeadings` keeps duplicate anchors distinct and empty headings excluded from entries while retaining their ordinal slots.
- Persisting on F9/toggle only (not transient hiding) is enforced by calling `setOpen` solely from header toggle/F9; tests assert transient Edit/Resources/Tasks/capability changes do not call `app:set-toc-open`.
