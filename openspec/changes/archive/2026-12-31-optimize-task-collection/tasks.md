# Tasks

- [x] 1.1 Extract a shared linear lexical list/task scanner with fenced-code state and candidate prefilter preserving list/checkbox syntax, text trimming, marker offsets, and ignoring code blocks across tasks and productivity.
- [x] 1.2 Add stat-keyed task cache/index invalidation to task collection, completion, page save/delete/rename, and watcher refresh; preserve ordering/ignored-folder/skip rules.
- [x] 1.3 Add parity tests for task syntax, code fences, nested/indented lists, completion offsets, cache invalidation, and large unrelated notes; measure before/after timings on Don Quijote.
- [x] 2.1 Update `docs/development/platform-spikes.md` or relevant development notes with task-cache design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor scanner/cache boundaries for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
