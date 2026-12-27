# Tasks

## 1. Repository scaffold and tooling

- [x] 1.1 Configure strict TypeScript, ESLint with core purity restrictions, Prettier, Vitest, electron-vite, and `package.json` scripts; install dependencies and verify `npm run typecheck`, `npm run lint`, and `npm run format:check`.
- [x] 1.2 Create `scripts/verify.sh`, `scripts/check-source-limits.sh`, and minimal Electron/Vue entry files so the scaffold builds an empty window; verify `npm run build`.
- [x] 1.3 Add `AGENTS.md` and update `openspec/config.yaml` with project constraints, Mermaid design rule, and documentation/refactor task rules.

## 2. Specification adaptation

- [x] 2.1 Update `openspec/specs/code-documentation/spec.md` through this change's delta to require TypeScript TSDoc, TypeDoc validation, documented exports, non-trivial algorithm comments, representative examples, and warning-free docs checks.
- [x] 2.2 Update `openspec/specs/development-environment/spec.md` through delta to require Ubuntu 26.04 with Node.js, Electron runtime tooling, Playwright, gettext, Debian packaging tools, OpenCode/OpenSpec, and host desktop access without Rust/GTK development requirements.
- [x] 2.3 Update `openspec/specs/project-documentation/spec.md` through delta so docs notebook validation is a TypeScript test and commands reference the Node toolchain.

## 3. Documentation update

- [x] 3.1 Update `docs/development.md` and `docs/development/verification.md` references for the new toolchain and commands; refresh `updated` timestamps while keeping relative links valid; verify with `openspec validate --all --strict` and the TypeScript docs validation test.

## 4. Refactor

- [x] 4.1 Simplify the scaffold scripts/configuration and remove duplicate command definitions without changing specified behavior; verify with `scripts/verify.sh` and `openspec validate --all --strict`.
