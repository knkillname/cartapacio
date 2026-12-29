---
type: "query"
date: "2026-12-29T06:20:58.710725+00:00"
question: "Why does RelPath connect Core Model Types and Paths to 30 other communities?"
contributor: "graphify"
outcome: "useful"
source_nodes: ["RelPath", "model/paths.ts", "validateRelPath", "asRelPath", "PathProblem", "node-watcher.ts"]
---

# Q: Why does RelPath connect Core Model Types and Paths to 30 other communities?

## Answer

Expanded from original query via vocab: [core, model, types, paths, notebook, relative, validation, path]. RelPath (src_core_model_paths_relpath, src/core/model/paths.ts:L10) has 130 incoming edges from 38 distinct files: 92 references, 37 imports, 1 contains (AST EXTRACTED). It spans 31 communities, 30 outside its own 'Core Model Types and Paths'. It is the shared branded string type for validated notebook-relative POSIX paths used by core models, storage ports/adapters, links, history, search, productivity, config, renderer, and MCP. The helper functions in the same file are split across 7 communities, showing paths.ts itself is cross-cutting. Bypass check: node-watcher.ts reimplements hidden-segment checking without using validateRelPath or RelPath.

## Outcome

- Signal: useful

## Source Nodes

- RelPath
- model/paths.ts
- validateRelPath
- asRelPath
- PathProblem
- node-watcher.ts