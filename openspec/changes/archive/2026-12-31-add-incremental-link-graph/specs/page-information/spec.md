# Spec Delta

## ADDED Requirements

### Requirement: Indexed page information graph
The application MUST maintain a disposable per-workspace link graph and tag index so Properties backlinks, outgoing links, and related pages are computed from indexed adjacency without rereading every note body. The graph MUST be invalidated or updated on saves, renames, moves, deletes, and external changes without modifying notebook files.

#### Scenario: Properties uses indexed adjacency
- **WHEN** the user opens Properties for a page in a large notebook with an existing link/tag index
- **THEN** `What Links Here`, `See Also`, and `Related Pages` match current disk links/tags without rereading unrelated note bodies

#### Scenario: Mutation updates graph edges
- **WHEN** a page is saved, renamed, moved, deleted, or externally changed
- **THEN** affected outgoing/backlink edges and tag memberships are updated or invalidated before the next Properties query, with exact same results as a fresh scan

#### Scenario: Malformed and unsafe targets stay excluded
- **WHEN** notes contain malformed front matter, ignored-folder links, external links, escaping paths, or symlink targets
- **THEN** the indexed graph excludes or reports them exactly as the full scan rules require and never writes inside the notebook

#### Scenario: Large-note unrelated bodies are skipped
- **WHEN** a notebook contains multi-megabyte notes with no inline link syntax or no path reference
- **THEN** graph construction/update does not parse those bodies as Markdown and keeps Properties responsive
