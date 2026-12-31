# Design

## Context

The current local prototype generator/harness lives under ignored `tmp/benchmarks` and measured substantial differences on a Don Quijote corpus (e.g. rename 7.1 s → 0.35 s). To make every optimization verifiable and reviewable, the generator/runner should be a first-class, reproducible tooling change rather than ad-hoc personal scripts.

## Goals / Non-Goals

**Goals:**
- Deterministic, self-contained, Spanish-literary corpus generator with rich Markdown structures and large notes.
- Stable machine-readable benchmark scenarios and baseline/candidate comparison.
- Local-only generated data with documented commands.

**Non-Goals:**
- No benchmark execution in the normal strict verify gate by default (timing variance); benchmark output is evidence recorded per optimization change.
- No external downloads, personal notebook content, or production runtime dependency.

## Decisions

Place generator and runner under a dedicated scripts/benchmark tool (or existing scripts area), parameterized by output directory and seed; write corpus to an ignored `tmp/benchmarks` path by default and support comparing a git archive of a baseline commit to a candidate tree. Each scenario prints JSON with operation name, elapsed ms, and semantic result counts; add deterministic structural assertions to catch generator drift.

```mermaid
flowchart LR
  A[Deterministic generator] --> B[Don Quijote test Cartapacio]
  B --> C[Benchmark runner]
  C --> D[Baseline tree / HEAD]
  C --> E[Candidate working tree]
  D --> F[Normalized metrics JSON]
  E --> F
  F --> G[Before/after evidence per optimization change]
```

```mermaid
classDiagram
  class DonQuijoteGenerator {
    +generate(targetDir, seed)
  }
  class BenchmarkRunner {
    +runScenario(name, corpus)
    +emitMetrics()
  }
  class EvidenceReport {
    +baseline
    +candidate
    +delta
  }
  DonQuijoteGenerator --> BenchmarkRunner : corpus
  BenchmarkRunner --> EvidenceReport : metrics
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `DonQuijoteGenerator` owns deterministic corpus generation, `BenchmarkRunner` owns scenario execution/timing, and `MetricsReporter` owns JSON/delta output. Generator does not know benchmark scenarios; runner does not know literary content.
- **Open/Closed (OCP):** scenarios are registered as named operations over a common corpus/context; new optimization scenarios are added without changing the generator or output schema.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** baseline and candidate runners expose the same scenario contract and normalized output shape; scenario functions receive only the context they need (storage, pages, workspace service, copies).
- **Dependency Inversion (DIP):** runner consumes core adapters/service interfaces and takes a corpus path plus optional baseline/candidate roots; it does not read personal notebooks or rely on Electron UI.
- **KISS:** plain TypeScript scripts and JSON metrics, no benchmark framework/network/dependency; generated corpus stays ignored/local and structural assertions catch drift.
- **DRY:** one scenario registry/metric schema is shared by baseline and candidate runs; one fixture generator defines all content, links, tasks, math, diagrams, and large manuscripts used by all optimization changes.
- **Design adjustment:** added a scenario registry and explicit semantic result counts alongside elapsed time so timings are only accepted when outputs/counts match baseline; no benchmark runs in the default strict verify gate due timing variance.
