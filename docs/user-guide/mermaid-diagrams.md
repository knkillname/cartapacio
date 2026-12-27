---
mime: application/x-cartapacio-note
title: Mermaid Diagrams
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Mermaid Diagrams

- **Mermaid Diagrams** is enabled by default and renders fenced `mermaid` code blocks as diagrams in Read view; disable it for the active notebook in **Notebook Settings** to keep them as code blocks. The info string is trimmed and matched case-insensitively, so ```` ```mermaid ````, ```` ```Mermaid ````, and surrounding whitespace all work; other languages and language-less fences remain ordinary code blocks.
- Diagrams are rendered offline in-process with a pure TypeScript Mermaid-to-SVG renderer bundled with the renderer; no external command, network request, or diagram service is needed, and no image, cache, or derivative files are written inside the notebook.
- Supported diagram types are flowcharts/graphs (`flowchart`, `graph`), sequence diagrams (`sequenceDiagram`), class diagrams (`classDiagram`), and state diagrams (`stateDiagram`). Other Mermaid diagram families and malformed syntax fall back to the original fenced code block plus the concise notice `Diagram could not be rendered` without stopping the rest of the page.
- Rendered diagrams use the active Read-view foreground, background—including a named color theme's page background—and contrast colors, rasterize at the active device scale, fit within the readable content width without horizontal overflow, expose an accessible diagram label/description, remain non-focusable so keyboard scrolling continues past them, and refresh when content, capability, color theme, contrast, or scale changes.
- With the capability disabled or in Edit view, the original fenced Mermaid source remains a normal code block or editable Markdown text.

## Example

```mermaid
flowchart LR
    Edit["Edit Markdown"] --> Read["Read view"]
    Read --> Render["Mermaid diagram"]
    Read --> Fallback["Code block fallback"]
```

The fence above renders as a diagram in Read view. In Edit view, or with **Mermaid Diagrams** disabled for the notebook in **Notebook Settings**, it appears as the editable `mermaid` source block; malformed syntax displays the original code block with the `Diagram could not be rendered` notice.

See also: [Preferences, Capabilities, and Plugins](preferences-and-plugins.md) and [LaTeX Math](latex-math.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
