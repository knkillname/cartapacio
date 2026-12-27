# Design

## Context

No Mermaid runtime existed in dependencies and runtime is offline without network; the reference Rust implementation used an isolated pure renderer with palette/font/scale inputs and bounded cache. OS-35 supplies a pure TypeScript offline SVG renderer and component in the same shape.

## Decisions

- `read/mermaid.ts` exposes `diagramType` (first non-comment keyword), `mermaidCacheKey(source + foreground + background + highContrast + fontFamily + rounded fontSize + scale)`, bounded FIFO cache (64) for successful renderings only, and `renderMermaid`. Supported headers: `flowchart`, `graph`, `sequenceDiagram`, `classDiagram`, `stateDiagram`, `stateDiagram-v2`; unknown headers/invalid syntax/empty/>4000-char sources return typed errors. Flow/class/state nodes parse id/shape/labels and arrow chains with optional labels into layered layouts; sequence diagrams parse participants/actors and message arrows. All labels/attributes are XML-escaped; palette supplies background/foreground/font/size/high-contrast stroke widths; output is self-contained SVG markup (no scripts/external resources).
- `MermaidNode.vue` reads active CSS theme/font/body-size variables plus app theme/appearance state, MutationObserver root-theme changes, resize/devicePixelRatio, and paints cached SVG into a role=img wrapper labeled `Mermaid diagram: %1$s` (or `Mermaid diagram`) with `data-mermaid-key`. Errors render the original fenced source in a code block plus `Diagram could not be rendered` notice without hiding surrounding content. Marks surface inherits theme background/foreground/font.
- `ReadView` passes `mermaidEnabled` from active features into `ReadContext`; `MarkdownNode` uses `MermaidNode` for fenced `code` nodes whose trimmed language equals `mermaid` case-insensitively while enabled, otherwise falls through to normal code rendering. Disabling capability or editing body re-renders live; Edit view always shows raw Markdown and no files are written beside notes.

## Diagram

```mermaid
classDiagram
    class MermaidRenderer {
      +diagramType()
      +mermaidCacheKey()
      +renderMermaid()
    }
    class MermaidNode {
      +state()
      +result()
      +paint()
    }
    class MarkdownNode
    class ReadView
    ReadView --> MarkdownNode : mermaidEnabled context
    MarkdownNode --> MermaidNode
    MermaidNode --> MermaidRenderer
```

Recognition/gating stays in Markdown traversal, pure SVG generation/caching in renderer module, and DOM/theme painting in the Vue component (SRP/DRY/KISS).

## Risks

- Falling back for unsupported types is required; parser supports common core types and rejects malformed syntax rather than hanging. Source size cap and escaping prevent unbounded layouts/injection; cache bounded to 64 entries.
- Theme refresh must work both via Pinia appearance updates and direct document root token changes; app deps + MutationObserver cover both while cache key changes invalidate stale SVG.
