# Spec Delta

## ADDED Requirements

### Requirement: Indexed productivity overview summaries
Productivity overview MUST derive project discovery and counts from disposable per-page productivity summaries maintained by reconcile/save invalidation instead of rereading every visible note on each overview request. It MUST preserve configured inbox/actions/waiting/someday behavior, project metadata parsing, diagnostics, optional annotations, task ordering, and no-shadow-database notebook rules.

#### Scenario: Overview reuses project summaries
- **WHEN** Productivity view refreshes on a large notebook with valid indexed page summaries
- **THEN** projects, next/waiting/scheduled counts, and diagnostics come from indexed project summaries plus configured layout notes without rereading unrelated note bodies

#### Scenario: Mutations invalidate affected summaries
- **WHEN** a project note is edited, created, deleted, renamed, or changed externally
- **THEN** the next productivity overview reflects updated outcome/status/tasks while preserving explicit external-change behavior

#### Scenario: Malformed metadata and annotations stay accurate
- **WHEN** project metadata or inline task annotations are malformed or have context/time/energy fields
- **THEN** overview diagnostics and parsed actions match a fresh full parse and never write inside notebooks
