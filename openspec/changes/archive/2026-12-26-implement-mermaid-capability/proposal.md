# Proposal

## Why

The default-enabled `mermaid` capability must recognize fenced mermaid blocks only while active, render them as accessible theme/font/scale-aware inline SVG diagrams in Read view without writing files, cache renderings, and fall back safely to the original code block with a notice for malformed or unsupported diagrams.

## What Changes

- Add a pure offline TypeScript Mermaid-to-SVG renderer supporting flowchart/graph, sequenceDiagram, classDiagram, and stateDiagram sources with capped source length, escaped SVG text, graph/sequence layout, palette/font/typography parameters, bounded success cache keyed by source/palette/font/size/scale, and typed errors.
- Add MermaidNode with theme/font/scale observation, cached SVG painting into accessible role=img wrappers with diagram-type labels, focused fallback literal code + notice for invalid/unsupported/unsafe sources, and escaped output.
- Gate Mermaid rendering in MarkdownNode/ReadView on active `mermaid` capability and trimmed case-insensitive `mermaid` fence recognition while keeping other languages/Edit source unchanged; add styles, POTFILES entry, and component/renderer tests.

No spec-level behavior changes (implements mermaid-diagrams requirements).
