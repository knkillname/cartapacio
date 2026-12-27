# Proposal

## Why

The default-enabled `math` capability must parse inline `$...$` and display `$$...$$` TeX only when active and render accessible, theme/scale-aware formulas in Read view with caching and safe literal fallbacks for malformed input.

## What Changes

- Gate Read-view math parsing on active `math` capability, normalize same-line `$$...$$` display math and inline display markers in core Markdown AST, and replace literal math placeholders with a bundled offline KaTeX MathNode using HTML+MathML vector output, role=math TeX accessible labels, display/inline flow, constrained width, and theme-inherited styling.
- Add cached formula renderer keyed by TeX source, display mode, active theme foreground, effective formula font size, and device scale; refresh on edited content, theme/polarity/high-contrast/text-scale changes and capability toggles; add malformed formala literal source + localized notice fallbacks without modifying notes; add direct `katex` dependency/CSS bundling and math styles.
- Add component tests for inline/display rendering, code/escape exclusions, surrounding link operability, malformed/unsafe fallback, cache reuse and invalidation, theme/scale refresh, accessibility, and capability toggling, plus core parser normalization tests.

No spec-level behavior changes (implements latex-math requirements).
