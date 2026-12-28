# Design

## Context

The repository uses standard roots (`package.json`, `tsconfig.json`, `README.md`, `LICENSE`, `CHANGELOG.md`, `AGENTS.md`, `.gitignore`, `install.sh`, `openmcp.json`) plus tool configs that are only consumed by npm scripts, CI, and tests. `electron-vite`, ESLint, Playwright, Vitest, TypeDoc, and Prettier all accept explicit config paths. Gettext uses a `POTFILES` inventory that is naturally grouped with `po/`.

## Goals / Non-Goals

**Goals:**

- Reduce tracked root files from 20 to 10 while keeping standard entry points at the root.
- Keep configs self-contained and path-correct when stored under `config/`.
- Keep all npm scripts, CI gates, tests, and documentation consistent with the new locations.

**Non-Goals:**

- Moving standard project entry points (`package.json`, `package-lock.json`, `tsconfig.json`, README, changelog, license, agents instructions, `.gitignore`, installer, generated `openmcp.json`).
- Changing runtime behavior, packaging layout, or translation catalogs.
- Changing source code under `src/`, `tests/`, `scripts/`, `docs/`, `openspec/`, or packaging assets beyond reference updates.

## Decisions

### `config/` for tool configurations

Place these files under `config/`:

- `electron.vite.config.ts`
- `eslint.config.js`
- `playwright.config.ts`
- `vitest.config.ts`
- `typedoc.json`
- `tsconfig.typedoc.json`
- `prettier.json` (was `.prettierrc.json`)
- `prettierignore` (was `.prettierignore`)

All path-sensitive configs resolve `projectRoot = resolve(__dirname, '..')` (or equivalent relative path) so builds, tests, and reports continue to target `src/`, `tests/`, `out/`, and `dist/` from the repository root. Package scripts pass explicit flags (`-c`/`--config`/`--options`/`--ignore-path`). `tsconfig.json` stays at the root for IDE/toolchain discovery and includes the moved configs.

Alternative considered: moving `tsconfig.json` too. Rejected to keep standard TypeScript editor/CLI discovery and avoid breaking external tool assumptions for marginal root reduction.

### `po/POTFILES`

Move `POTFILES` into `po/`, where the gettext template, catalog directories, and `LINGUAS` live. Update `scripts/i18n.mjs` to read `po/POTFILES`; fixtures in i18n tests create `po/POTFILES`. Packaging tests copy `po/` (including its inventory) and read from `po/POTFILES`.

### Stray root note

Delete `cartapacio.md`, an empty unreferenced note with only front matter and an empty H1 that was accidentally committed in a workspace housekeeping commit.

### Verification

Update tests that assert config locations and exact package scripts, add a root-layout contract assertion that standard files remain at root and moved configs exist under `config/`, and run the full strict gate including build, TypeDoc, E2E, scenario coverage, and OpenSpec validation.

### Diagram

```mermaid
classDiagram
  class RootEntryPoints {
    +package.json
    +package-lock.json
    +tsconfig.json
    +README.md
    +CHANGELOG.md
    +LICENSE
    +AGENTS.md
    +.gitignore
    +install.sh
    +openmcp.json
  }
  class ToolConfigs {
    +config/electron.vite.config.ts
    +config/eslint.config.js
    +config/playwright.config.ts
    +config/vitest.config.ts
    +config/typedoc.json
    +config/tsconfig.typedoc.json
    +config/prettier.json
    +config/prettierignore
  }
  class I18nSources {
    +po/POTFILES
    +po/cartapacio.pot
    +po/LINGUAS
    +po/locale catalogs
  }
  class ProjectScripts {
    +resolve project root
    +invoke tools with explicit config flags
  }
  RootEntryPoints --> ProjectScripts : npm entry points
  ProjectScripts --> ToolConfigs : load tool configs
  ProjectScripts --> I18nSources : check/extract/compile
```

The layout follows **SOLID** by giving each tool config one home and one responsibility; **DRY** by resolving shared project-root/path logic inside each config and keeping `po/` as the single gettext source area; and **KISS** by moving files and updating explicit path references instead of adding compatibility shims or duplicate root configs.

## Risks / Trade-offs

- [Tool configs resolve relative paths differently when nested] → Use explicit `resolve(__dirname, '..')` project roots for key configs and verify each command (`build`, `lint`, `vitest`, Playwright, TypeDoc, Prettier).
- [Editors expect Prettier config at root] → `prettier.json`/`prettierignore` under `config/` remain discoverable via explicit scripts and documentation; no hidden duplicate root config is kept.
- [Moving POTFILES could break packaging/i18n fixtures] → Update `scripts/i18n.mjs`, i18n/packaging tests, and docs together, then run catalog and packaging suites.
- [Stray note might be referenced externally] → Repo-wide search shows no references; it is an empty auto-created note, safe to remove.
