# Proposal

## Why

The runtime and interface specifications were written for GTK4, libadwaita, and Rust gettext bindings. The rewrite runs as an Electron application with a sandboxed Vue 3 renderer, CSS design tokens, shared isomorphic theme/i18n modules, and a Node/TypeScript gettext toolchain. Platform-specific terms must change while preserving every user-visible behavior, shortcut, layout threshold, and accessibility rule.

## What Changes

- Adapt `app-shell` from a GTK4/libadwaita binary to a sandboxed Electron application with a secure IPC boundary, bundled assets, Electron runtime packaging, TypeScript strict static analysis, and the 1,000-line source limit. Add explicit Electron security and cross-platform adapter requirements.
- Adapt `notebook-interface` wording from GTK/libadwaita widgets to Vue 3 accessible components and CSS design tokens while keeping header policy, placeholders, access keys, responsive behavior, and shortcuts.
- Adapt `reading-themes` from libadwaita-only style control to Electron `nativeTheme` polarity plus shared theme tokens, with optional Linux-only `gsettings` appearance support and no subprocesses on macOS.
- Adapt `internationalization` from Rust gettext bindings to a shared TypeScript runtime and bundled JSON catalogs with GNU gettext `.po` sources, TS/Vue extraction, and minimal main-process native strings.
- Adapt `page-toc` placement wording from libadwaita split view to CSS/overlay layout with identical breakpoints and accessibility.

## Capabilities

### Modified Capabilities

- `app-shell`
- `notebook-interface`
- `reading-themes`
- `internationalization`
- `page-toc`

## Impact

Affects implementation architecture, contributor constraints, and wording in the listed specs. No user-visible workflow, file format, or keyboard shortcut changes.
