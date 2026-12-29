# Proposal

## Why

Cartapacio is a strict TypeScript codebase, but development and release tooling still uses plain JavaScript: the ESLint configuration and every script under `scripts/` are `.js`/`.mjs` files that bypass strict type checking and keep two languages in the repository. Converting the remaining tooling to TypeScript makes the whole repository consistently typed, catches script regressions during `vue-tsc`, and removes the JavaScript/MJS exception from the source policy.

## What Changes

- Convert `config/eslint.config.js` and every `.mjs` script under `scripts/` (including the scenario coverage modules, i18n tooling, Linux/macOS/Windows packaging and finalizers, and smoke runners) to strict TypeScript with `.ts` extensions and typed module boundaries.
- Extend the strict TypeScript project to include `scripts/**/*.ts` and `config/eslint.config.ts`, enabling `.ts`-extension imports for Node-native tooling while keeping `noEmit` type checking through `vue-tsc`.
- Run tooling TypeScript through the pinned `tsx` dev dependency (with `jiti` for loading the TypeScript ESLint config), update `package.json`, shell scripts, CI workflows, tests, and `scripts/check-source-limits.ts` so no `.js`/`.mjs` source files remain in the repository.
- Update the affected specifications, documentation notebook pages, `AGENTS.md`, and scenario coverage/docs references to the TypeScript tooling paths and commands.
- No user-facing runtime behavior, packaging layout, release asset naming, or persisted format changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: the source file line-limit requirement now applies to TypeScript, Vue, and CSS source files after the JavaScript/MJS tooling removal.

## Impact

- Build/tool configuration: `package.json`, `package-lock.json`, `tsconfig.json`, `config/eslint.config.ts`, `scripts/**/*.ts`, `scripts/verify.sh`, `scripts/verify-platform.sh`, `scripts/i18n.sh`, and release/smoke shell scripts.
- CI and tests: `.github/workflows/verify.yml`, `.github/workflows/release.yml`, script-path references and fixtures in `tests/**/*.ts`, and scenario coverage documentation.
- Documentation and governance: `AGENTS.md`, `docs/development/*.md`, `docs/installation.md`, `docs/development.md`, and `tmp/masterplan.md` §10 checklist entry.
