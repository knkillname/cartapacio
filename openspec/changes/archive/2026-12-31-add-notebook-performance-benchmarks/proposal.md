# Proposal

## Why

Performance changes need a deterministic, reproducible large-notebook fixture and benchmark harness to prove algorithmic improvements without relying on personal notebooks or ad-hoc scripts.

## What Changes

- Add a deterministic generator for a Don Quijote–themed test Cartapacio with linked books, places, friends/enemies, stories, tables, formulas, Mermaid diagrams, SVG resources, tasks, journal entries, ignored folders, and large manuscript notes.
- Add an ignored/temp benchmark runner that supports clean baseline vs working-tree comparisons for scan, reconcile, link rewrite/rename, search, task collection, page information, storage I/O, productivity, recovery, and ZIP commits; emits machine-readable metrics without network or personal content.
- Keep generated corpus and benchmark outputs out of git; document how to run it and require before/after evidence in optimization changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-performance`: add deterministic benchmark corpus/harness requirements and performance evidence workflow.

## Impact

- Tooling: benchmark generator/runner scripts and docs; no runtime application behavior change.
- Tests/examples: deterministic generator validation, representative corpus checks, and documented benchmark command; generated data remains ignored/local.
