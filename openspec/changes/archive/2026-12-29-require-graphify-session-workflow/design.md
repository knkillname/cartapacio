# Design

## Context

Graphify is installed globally under `/home/mario/.config/opencode/skills/graphify/` with an OpenCode plugin that reminds agents to query `graphify-out/`. Because the project `AGENTS.md` had no Graphify rule, agents could ignore that skill and use expensive text searches instead.

## Decisions

- Add a `## Graphify` section to `AGENTS.md` with mandatory session-start and querying behavior, matching the user's workflow.
- State that `graphify-out/graph.json` is the presence check and that a missing graph must be built first using the `graphify` skill.
- Preserve the existing rule that generated `graphify-out/` output is not committed.

```mermaid
flowchart LR
  Session[Session start] --> Check{graphify-out/graph.json exists?}
  Check -->|no| Build[Run graphify skill first]
  Check -->|yes| Query[Use graphify skill to query graph]
  Build --> Query
  Query --> Work[Code exploration and changes]
```

KISS: one concise section in the existing agent instruction file. DRY: centralizes the rule in `AGENTS.md` so every session receives it.

## Risks / Trade-offs

- [Agents may skip the check under urgency] → Use explicit "first action" wording and point to the exact presence file.
- [Fresh clones lack a graph] → The rule instructs agents to build it with the skill before exploring the codebase.
