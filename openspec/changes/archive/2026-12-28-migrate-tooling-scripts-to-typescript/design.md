# Design

## Context

The application source is already strict TypeScript, but repository automation lives in `config/eslint.config.js` and `scripts/**/*.mjs`. Those scripts are invoked directly by Node from shell gates, package scripts, tests, and CI jobs, and some import sibling modules. They currently receive no `vue-tsc` checking because the TypeScript project only includes `.ts`, `.vue`, and the `.mjs` files without JavaScript checking. Node's native type stripping cannot be assumed on every contributor/CI runtime, so tooling needs an explicit, pinned TypeScript execution path.

## Goals / Non-Goals

**Goals:**

- Make every repository source and tooling module strict TypeScript.
- Keep tooling invocations simple and deterministic across Ubuntu, macOS, and Windows CI, including fixture copies run outside the repository root.
- Preserve all existing CLI behavior, output messages, packaging assets, and exit codes.
- Ensure `vue-tsc --noEmit`, ESLint, Prettier, OpenSpec validation, and all script-driven tests pass.

**Non-Goals:**

- No product runtime, Electron, renderer, storage format, release asset, or installer behavior changes.
- No migration of shell/PowerShell scripts (`.sh`, `.ps1`) or generated build output under `out/`/`tmp/`.
- No new runtime dependency; `tsx` and `jiti` are dev-only.

## Decisions

- Convert tooling modules in place to `.ts` and import siblings with explicit `.ts` extensions; add `allowImportingTsExtensions` to `tsconfig.json` (valid with `noEmit`) and include `scripts/**/*.ts` plus `config/eslint.config.ts`.
- Use `tsx` as the pinned devDependency launcher (`node --import tsx scripts/foo.ts`) so scripts run identically on Node versions without native type stripping; use `jiti` for ESLint's TypeScript config loader. Test fixtures outside the repo pass an absolute `tsx` loader path so copied scripts remain runnable.
- Add explicit data-model types in `scripts/spec-scenario-coverage/types.ts` and per-script option/result interfaces, using `unknown` plus narrowing for YAML/JSON/CLI input instead of `any`.
- Keep `packaged-app-smoke.ts` dependency-free at runtime (Node built-in WebSocket/fetch/process only) and type its minimal CDP protocol subset locally.
- Remove `.js`/`.mjs` from `scripts/check-source-limits.ts` extensions after conversion and update its test fixtures to `.ts`.
- Preserve the existing spec delta only for the source line-limit wording in `app-shell`.

```mermaid
classDiagram
  class ToolScript {
    +run(argv: string[]) Promise~void~
    +parseArgs(argv: string[]) Options
  }
  class ScenarioCoverageModules {
    +scenarios.ts
    +manifest.ts
    +reports.ts
    +coverage.ts
    +types.ts
  }
  class PackagingScripts {
    +package-macos.ts
    +finalize-macos.ts
    +package-windows.ts
    +finalize-windows.ts
  }
  class ToolingRuntime {
    +tsx loader
    +jiti ESLint config loader
  }
  class TypeScriptConfig {
    +strict: true
    +allowImportingTsExtensions: true
    +include scripts/**/*.ts
  }
  ToolScript <|-- ScenarioCoverageModules
  ToolScript <|-- PackagingScripts
  ToolingRuntime --> ToolScript : executes
  TypeScriptConfig --> ToolScript : type-checks
  TypeScriptConfig --> ScenarioCoverageModules : type-checks
  TypeScriptConfig --> PackagingScripts : type-checks
```

## Risks / Trade-offs

- [Tooling adds dev dependencies] -> `tsx`/`jiti` are dev-only, pinned in `package-lock.json`, and do not enter the Electron bundle; fallback is direct `node --import tsx` invocation across scripts/tests.
- [Fixture copies fail to resolve loader from temp cwd] -> tests pass the absolute `tsx` loader module path rather than relying on cwd resolution.
- [Strict typing exposes dynamic YAML/JSON shapes] -> use small type guards and explicit interfaces; preserve runtime validation behavior and diagnostics.
