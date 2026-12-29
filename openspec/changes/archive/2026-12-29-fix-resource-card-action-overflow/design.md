# Design

## Context

`ResourcesView.vue` renders each resource as `.cp-resource-item` containing `.cp-resource-open` and `.cp-resource-actions`. The grid uses `minmax(170px, 1fr)` and `.cp-resource-actions` is a non-wrapping flex row, so two padded action buttons overflow narrow cards and localized/large-text labels make the overflow worse.

## Goals / Non-Goals

**Goals:**

- Keep action buttons inside the card at every width and text scale.
- Preserve keyboard focus order, accessible labels, grid/list modes, and card content.

**Non-Goals:**

- Changing resource operations, labels, dialogs, or host behavior.
- Redesigning the Resources view outside containment/wrapping.

## Decisions

- Add `min-width: 0` to `.cp-resource-item` and `.cp-resource-open` so flex/grid children can shrink below intrinsic content width (**SOLID** single layout responsibility; **KISS** standard flex fix).
- Add `flex-wrap: wrap` and `min-width: 0` to `.cp-resource-actions`, letting `Rename…` and `Delete` wrap onto a second row instead of overflowing; keep `gap` and keyboard order unchanged.
- Change grid track minimum to `minmax(min(220px, 100%), 1fr)` so normal labels fit side-by-side when space allows while narrow viewports never force overflow.
- Add a regression assertion in the existing Resource Explorer component test that reads `resources.css` and verifies containment/wrapping rules.

```mermaid
classDiagram
  class ResourceItem {
    +min-width: 0
  }
  class ResourceOpen {
    +min-width: 0
  }
  class ResourceActions {
    +flex-wrap: wrap
    +min-width: 0
  }
  class ResourceGrid {
    +minmax(min(220px, 100%), 1fr)
  }
  ResourceItem --> ResourceOpen
  ResourceItem --> ResourceActions
  ResourceGrid --> ResourceItem
```

## Risks / Trade-offs

- [Buttons may wrap to two lines in narrow cards] → Preferred over clipping/overflow; card height grows naturally and remains accessible.
- [Grid cards become slightly wider when space permits] → Uses responsive `min(220px, 100%)` so narrow views still fit without horizontal scrolling.
