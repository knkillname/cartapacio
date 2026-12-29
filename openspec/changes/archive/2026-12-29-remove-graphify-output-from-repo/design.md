# Design

## Context

Graphify writes a knowledge graph, HTML visualization, reports, and caches to `graphify-out/`. Commit `3f96f13` versioned that generated directory. GitHub Linguist counts `graphify-out/graph.html` as HTML source, distorting repository language statistics.

## Decisions

- Untrack `graphify-out/` with `git rm -r --cached graphify-out` and add `graphify-out/` to `.gitignore`; keep the existing local directory on disk so Graphify remains immediately usable without rebuilding.
- Keep `../graphify-out` in `config/prettierignore` so local generated output is not formatted.
- Do not change Graphify usage in the project workflow; only stop publishing its generated artifacts.

```mermaid
flowchart LR
  Source[Repository source] --> Graphify[Graphify local tool]
  Graphify --> Out[graphify-out/ ignored]
  Out -.->|not committed| Git[Git / GitHub language stats]
  Source --> Git
```

KISS/DRY: one ignore rule removes generated artifacts from Git without adding tooling code.

## Risks / Trade-offs

- [Fresh clones will not include a prebuilt graph] → Contributors can run Graphify locally to generate it; tracked output was stale cache anyway.
- [GitHub language stats may update asynchronously] → Linguist recomputes after the removal commit lands on `main`.
