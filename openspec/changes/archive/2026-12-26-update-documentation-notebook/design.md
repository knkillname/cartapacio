# Design

## Context

Cartapacio is implemented as one Electron + Vue 3 + TypeScript codebase with a pure isomorphic core. The docs/ folder is itself a Cartapacio notebook and is validated by Vitest. Existing pages mixed historical native-stack wording with current commands, which would mislead release and development work.

## Decisions

- Keep the existing documentation notebook structure and page paths so inbound links and front matter remain stable; update content in place and refresh `updated` timestamps.
- Document accurate current behavior: Electron main/preload/renderer boundaries, XDG/app-path storage, CodeMirror 6, bundled KaTeX, offline pure TypeScript Mermaid renderer (flowchart/graph/sequence/class/state), source PO catalogs bundled in the renderer with compiled JSON overrides via `CARTAPACIO_LOCALEDIR`, native gettext desktop/installer/CLI catalogs, and fixture-based release scripts/CI gates.
- Validate docs in TypeScript (`tests/docs.test.ts`): front matter/H1/timestamps, relative Markdown links, local image existence, `docs/cartapacio.toml`, required pages, README relative links, live feature examples across user-guide pages, Electron/Vue/TypeScript + platform guidance, and rejection of legacy toolchain commands/widget names.
- Keep feature live examples in their existing user-guide pages (TypeScript code fence, pipe table, checked/pending task items, inline/display math, Mermaid flowchart, bundle image asset, relative links, heading hierarchy) so opening docs/ in Cartapacio demonstrates the capabilities.

## Diagram

```mermaid
classDiagram
    class DocumentationNotebook {
      +frontMatter()
      +relativeLinks()
      +liveExamples()
      +stackGuidance()
    }
    class DocsValidationTest {
      +validateConfig()
      +validateCoverage()
      +rejectLegacyGuidance()
    }
    DocumentationNotebook --> DocsValidationTest : verified by
```

Documentation pages stay the single user/contributor source; the Vitest validator encodes structural, example, and stack invariants without duplicating page content (SRP/DRY/KISS).

## Risks

- Overly broad stale-word bans could reject legitimate historical/architecture notes; the test targets specific obsolete commands/widgets while allowing accurate mentions of runtime compatibility libraries and the pure-core boundary.
- Docs link rewrites can break relative paths after moving pages; the validator checks every relative `.md` link and local image.
