# Proposal

## Why

Graphify is installed as an OpenCode skill and plugin, but `AGENTS.md` did not tell agents to use it. Agents therefore relied on raw `grep` searches even when a local knowledge graph existed, wasting time and tokens.

## What Changes

- Add a Graphify section to `AGENTS.md` requiring agents to use the `graphify` skill and query the existing graph for codebase, architecture, file-relationship, and project-content questions before raw file search.
- Require checking `graphify-out/graph.json` at session start and, if missing, making graph creation with the `graphify` skill the first action of the session.
- Keep generated `graphify-out/` output local and ignored by Git.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. Repository agent instructions only (`skip_specs: true`).

## Impact

- `AGENTS.md`
