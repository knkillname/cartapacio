# AGENTS.md

## Project

Cartapacio is a personal desktop wiki backed by a local-first Markdown notebook, rewritten as one TypeScript codebase with an isomorphic core, Electron host, and Vue 3 renderer. It follows GNOME HIG / Adwaita-inspired styling with CSS design tokens.

- `src/core/` is isomorphic: zero `node:*`, `electron`, Vue, or DOM imports. It owns document/note codecs, notebook models, links, tasks, search, config, theme tokens, i18n runtime, internal feature registry, ports, and application use cases.
- `src/electron/main/` is the trusted host: lifecycle, IPC router, security, storage/watcher/job adapters, platform integration.
- `src/electron/preload/` exposes only the typed `contextBridge` API.
- `src/renderer/` is the sandboxed Vue 3 app and must not import Node/Electron.
- `docs/` is a Cartapacio documentation notebook, not loose Markdown; keep front matter, headings, relative links, and updated timestamps valid.
- No Rust backend, no third-party plugin execution, no local HTTP loopback server, and no network fetches for content/assets.

## Working communication

- Think out loud for the user by sharing brief, visible progress updates before and during work: state what you are about to do, what you found, what you will do next, and any blocker or failed assumption. Keep the narration concise, factual, and in the user's language.

## Source organization

- Organize by domain; files stay at or below 1,000 lines (enforced by `scripts/verify/check-source-limits.ts`).
- Modules start with a documentation overview. Document exported core APIs with TSDoc; document non-obvious algorithms, accessibility, and security constraints.
- Core path handles are validated notebook-relative `RelPath` values; platform adapters convert to/from OS paths or handles.
- All persisted notebook/XDG formats from the Rust reference are preserved on Linux; platform roots are selected through adapters.

## Graphify

- Use the `graphify` skill for any codebase, architecture, file-relationship, or project-content question, and consult the existing knowledge graph before raw file searches.
- At the start of every session, check whether `graphify-out/graph.json` exists. If it is missing, the first action must be to run the `graphify` skill to build the graph for the current repository before exploring code or starting implementation.
- Keep generated `graphify-out/` output, caches, and reports local and ignored by Git; never commit them.

## Verification

Run before finishing every change:

```bash
scripts/verify/verify.sh
```

It runs formatting, ESLint (including core/renderer import restrictions), `vue-tsc`, source line limits, Vitest, electron-vite build, TypeDoc validation, OpenSpec strict validation, and i18n catalog checks. E2E/release checks run as described in `docs/development/verification.md`.

## OpenSpec

- Every implementation item must map one-to-one to an OpenSpec change listed in `tmp/masterplan.md` §10. No implementation work outside a change.
- Changes affecting specs use delta specs under `specs/<capability>/spec.md`; changes with no spec-level behavior change set `skip_specs: true` in `.openspec.yaml` and contain no delta files.
- Proposals include Mermaid UML design applying SOLID/DRY/KISS. Every `tasks.md` ends with a documentation update task followed by a refactor task.
- Before archiving a change, run the OpenSpec verification workflow (`openspec-verify-change`) and resolve every CRITICAL, WARNING, and SUGGESTION finding by updating implementation, tests, or artifacts; never archive a change with unresolved recommendations.
- Validate with `openspec validate --all --strict`, archive completed changes, and commit after each change.
- All repository content is written in English.
