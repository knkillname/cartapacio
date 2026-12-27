# Proposal

## Why

Notebook settings live in optional `cartapacio.toml` with per-key validation and format-preserving updates, while capabilities and shell plugins are resolved from app defaults plus notebook overrides. The core needs these pure parsers, edit planners, registries, and resolvers before the Electron host or settings dialogs can use them.

## What Changes

- Implement TOML notebook configuration parse/validate with structured diagnostics, path normalization, ignored-folder conflict rules, and the default new-notebook template.
- Implement format-preserving configuration edit plans that preserve comments, unknown keys, and unrelated settings.
- Implement internal capability/shell-plugin descriptors, registry validation, requested preferences, effective feature sets, and notebook override resolution.
- Add golden fixture and unit tests.

No spec-level behavior changes.
