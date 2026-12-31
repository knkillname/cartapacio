# Spec Delta

## ADDED Requirements

### Requirement: Reproducible large-notebook performance benchmarks
The repository MUST provide a deterministic generator and benchmark harness for a Don Quijote–themed multi-megabyte notebook containing linked pages, tasks, tables, formulas, Mermaid diagrams, SVG resources, journal entries, an ignored folder, and large manuscript notes. Generated corpus and results MUST stay local/ignored, MUST NOT require network access or personal notebook data, and performance changes MUST report before/after timings from this harness.

#### Scenario: Deterministic Don Quijote corpus generation
- **WHEN** the benchmark generator runs with a target directory
- **THEN** it deterministically creates the documented page/resource/config corpus with expected counts and rich link/task/math/table/diagram content without reading personal notebooks

#### Scenario: Harness measures optimization scenarios
- **WHEN** the benchmark runner executes against a clean baseline and a candidate implementation
- **THEN** it records comparable timings for scan, reconcile, link rewrite/service rename, search, task collection, page information, productivity, storage, recovery, and archive operations with stable result counts

#### Scenario: Generated data stays out of repository history
- **WHEN** the generator or runner executes in the repository
- **THEN** output folders/files remain in ignored temporary locations, require no network, and do not modify product notebooks or app state
