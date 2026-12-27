# Design

## Context

Core Markdown parser already gates `micromark-extension-math` behind `MarkdownFeatures.math`; mdast-util-math yields `inlineMath`/`math`. KaTeX is already available offline with fonts/CSS and produces accessible MathML+HTML without network requests.

## Decisions

- `parseMarkdown` normalizes same-line `$$...$$` standalone paragraphs into block `math` nodes and marks inline `$$` inlineMath nodes with `mathDisplay: true`, preserving raw TeX in `value`; disabled math never invokes the parser extension so source renders as literal text. ReadView passes active `math`/`tables` features on every recompute so toggles re-render live.
- `read/math.ts` wraps `katex.renderToString` with `throwOnError: true`, `trust: false`, `strict: 'ignore'`, HTML+MathML output; successful results are cached by `mathCacheKey(tex, display, color, fontSize, scale)` (rounded values), malformed results are not cached and increment diagnostics for tests. `MathNode.vue` observes app theme/appearance state, root CSS variables (`--cp-ink`, `--cp-body-size`), MutationObserver root-theme mutations, and window resize/devicePixelRatio to compute the key; it paints cached HTML into a role=math wrapper with `aria-label=tex`, inline vs centered block display font sizes (inline body size, display 1.15×), and no focus trap. Malformed/unsafe TeX renders literal delimiters + localized `Formula could not be rendered` fallback without harming surrounding Markdown.
- KaTeX CSS is bundled via main renderer import and typography overrides keep `.katex` at container size with `color: inherit`; display formula containers scroll horizontally within the reading width for wide formulas. CSP remains `'self'` (bundled fonts only, no network).

## Diagram

```mermaid
classDiagram
    class MarkdownParser {
      +parseMarkdown(features)
      +normalizeMathNodes()
    }
    class MathCache {
      +mathCacheKey()
      +renderMath()
      +mathRenderStats()
    }
    class MathNode {
      +state()
      +result()
      +paint()
    }
    class ReadView
    ReadView --> MarkdownParser
    ReadView --> MathNode
    MathNode --> MathCache
```

Parser gating, pure cached rendering, and component painting stay separated; TeX output is generated once per context key and reused (SRP/DRY/KISS).

## Risks

- KaTeX HTML injection is avoided by `trust:false` and setting only cached renderer output into a dedicated role=math element (no raw Markdown HTML); malicious URLs render escaped/rejected and never create executable links.
- Theme changes via direct document root mutation or app store both invalidate cache through app state + MutationObserver, while cache keys avoid unbounded variants via rounded size/scale values.
