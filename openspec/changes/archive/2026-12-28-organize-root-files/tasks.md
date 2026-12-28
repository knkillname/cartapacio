# Tasks

## 1. Root layout reorganization

- [x] 1.1 Create `config/` and move `electron.vite.config.ts`, `eslint.config.js`, `playwright.config.ts`, `vitest.config.ts`, `typedoc.json`, and `tsconfig.typedoc.json` into it; move `.prettierrc.json`/`.prettierignore` to `config/prettier.json`/`config/prettierignore`; adjust relative paths and update `package.json` scripts, `tsconfig.json`, and CI config detection.
- [x] 1.2 Move `POTFILES` to `po/POTFILES`, update `scripts/i18n.mjs` and i18n/packaging tests/fixtures to use the new path, and remove the unreferenced empty root `cartapacio.md` note.
- [x] 1.3 Update tests and documentation references for the moved configuration files and `po/POTFILES`, add a root-layout contract check that standard root files remain and moved configs live under `config/`, refresh `updated` timestamps, and verify `npm run docs:check`, `bash scripts/i18n.sh check`, and focused tests.

## 2. Refactor and verification

- [x] 2.1 Refactor moved configs and path helpers for clarity and consistency without changing behavior, verify source files remain at or below 1,000 lines with module overviews/TSDoc, run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit it.
