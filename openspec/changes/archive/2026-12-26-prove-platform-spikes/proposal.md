# Proposal

## Why

Before implementing the full rewrite, the platform assumptions with the highest failure cost must be validated or given explicit fallbacks: atomic filesystem writes and path containment, watcher/index reconciliation, Electron job isolation and cancellation, lifecycle/security boundaries, packaging/sandbox constraints, Markdown/editor/TOML/YAML parity, and browser/Android capability limits.

## What Changes

- Record architecture decision records (ADRs) for the platform spikes in the documentation notebook.
- Add a verification test that the ADR set covers every required spike and that core source boundaries remain free of forbidden imports.

No application behavior changes.
