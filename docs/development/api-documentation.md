---
mime: application/x-cartapacio-note
title: API Documentation
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
---

# API Documentation

Cartapacio is a TypeScript codebase. Every module starts with a TSDoc overview comment describing its responsibility and purity boundary, and exported core APIs carry TSDoc on public types, functions, and constants. The isomorphic core under `src/core/` is the published TypeDoc entry point (`src/core/index.ts`, configured by `config/typedoc.json`).

Generate API documentation into the ignored `out/docs/` directory with:

```bash
npm run docs:check
# or open the generated HTML after building
npx typedoc --options config/typedoc.json && xdg-open out/docs/index.html
```

`npm run docs:check` is part of `scripts/verify/verify.sh` and runs TypeDoc with `validation.invalidLink: true`, `validation.notDocumented: true`, and `treatWarningsAsErrors: true`, so broken `{@link ...}` references, undocumented exported core declarations, unresolved exports, and documentation warnings fail verification. Private and external declarations are excluded from the published output, while module overviews remain visible for contributors reading the source. `tests/docs-scenarios-code-documentation.test.ts` includes a contract fixture proving that an undocumented exported declaration fails strict TypeDoc with warnings as errors.

Executable behavior examples live in the Vitest suites under `tests/`—unit suites for `src/core/` and component/host suites for the Electron/Vue layers—and the documentation notebook pages include live Markdown, math, diagram, table, task, link, and resource examples validated by `tests/docs.test.ts`.

Contributor guides use the same TSDoc conventions: add a module overview to new TypeScript/Vue source files, document exported functions and non-obvious options, keep links valid, and verify with `bash scripts/verify/verify.sh`.

See also: [Verification](verification.md), [Development](../development.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
