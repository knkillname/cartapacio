# Proposal

## Why

The documentation notebook still described the pre-rewrite Rust/GTK toolchain, native widget APIs, stale MathJax/Mermaid support, and old gettext/Cargo commands. Contributors and users need docs that accurately describe the Electron 45 + Vue 3 + TypeScript architecture, platform/degraded-support boundaries, current verification/i18n/TSDoc/release tooling, and live feature examples validated by tests.

## What Changes

- Rewrite README and documentation notebook pages for the Electron/Vue/TypeScript stack, core/host/renderer boundaries, Ubuntu 26.04 primary support, macOS development limitations, and future degraded browser/Android adapters.
- Rewrite contributor guides for TypeScript capability/shell-plugin registries, TSDoc/TypeDoc checks, gettext/JSON catalog commands and source-only policy, Electron locale verification, manual UI checks, verification, and release checklist (including live feature examples such as TypeScript highlighting, tables, KaTeX math, Mermaid, tasks, links, and resources).
- Expand the TypeScript docs validation test to check timestamps, relative links/images, notebook config, required pages/README links, live feature examples, stack guidance, and absence of legacy toolchain instructions; refresh all docs timestamps.

No spec-level behavior changes (`skip_specs: true`, docs-only).
