---
mime: application/x-cartapacio-note
title: Verification
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-26T19:00:00+00:00
tags:
  - documentation
  - development
---

# Verification

Run the shared strict verification gate from the repository root:

```bash
scripts/verify.sh
```

The script runs, in order:

1. `npm run format:check` — Prettier formatting check.
2. `npm run lint` — ESLint with TypeScript, Vue, and core/renderer import-purity rules.
3. `npm run typecheck` — `vue-tsc --noEmit` strict type checking.
4. `npm run check:limits` — every source file must stay at or below 1,000 lines.
5. `npm test` — Vitest unit, contract, store, component, and docs-notebook tests.
6. `npm run build` — production Electron/Vue build through electron-vite.
7. `npm run docs:check` — warning-free TypeDoc/TSDoc validation.
8. `openspec validate --all --strict` — strict OpenSpec change and spec validation.
9. `scripts/i18n.sh check` — gettext catalog syntax, format, and shipped-locale completeness.

Playwright Electron E2E tests run separately with `npm run test:e2e`; packaging and installer tests run from the release scripts. Golden compatibility fixtures captured from the Rust reference live under `tests/fixtures/` and are validated by `npm test`. Manual host checks are recorded in the [Release Checklist](release-checklist.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
