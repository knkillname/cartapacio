---
mime: application/x-cartapacio-note
title: OpenSpec Workflow
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T02:00:00+00:00
tags:
  - documentation
  - development
---

# OpenSpec Workflow

New features and behavior changes use OpenSpec so the motivation, observable contract, design, and implementation tasks stay together.

## Creating a change

1. Run `openspec new change "<kebab-case-name>"` and write the planning artifacts under `openspec/changes/<name>/`.
2. Create `proposal.md` explaining **Why**, **What Changes**, **Capabilities**, and **Impact**, including Mermaid UML diagrams that show a SOLID, DRY, and KISS design.
3. Create delta specs under `specs/<capability-path>/spec.md` using ADDED, MODIFIED, REMOVED, or RENAMED requirements that preserve existing scenario names where required.
4. Create `design.md` with the architecture, decisions, alternatives, Mermaid UML diagrams, and risks.
5. Create `tasks.md` with ordered verifiable tasks that finish with a refactoring task. Implementation-only changes that require no spec delta use `skip_specs: true` in `.openspec.yaml` and explain in the proposal that no spec-level behavior changes.

## Documentation update task

Every change task list MUST include a final documentation update task before the refactoring task. When a change affects user-facing behavior, installation, note format, or contributor workflow, that task MUST update the relevant pages under `docs/`, refresh their `updated` timestamps, and keep relative links valid. When a change affects no documentation page, the task MUST explicitly record that no documentation update is needed.

The project documentation lives in the [Cartapacio Documentation](../home.md) notebook; see [Collaborating](../collaborating.md) for contribution expectations.

## Verifying and archiving

Run `openspec validate --all --strict` and the full [verification suite](verification.md) before finishing. Before archiving, run the `openspec-verify-change` verification workflow against the implemented change and resolve every CRITICAL, WARNING, and SUGGESTION finding by updating implementation, tests, or artifacts. Re-run the strict checks and confirm there are no unresolved recommendations; changes with unresolved verification findings MUST NOT be archived. Archive completed changes with the OpenSpec archive workflow after review so their delta specs are merged into `openspec/specs/`. The repository configuration and `AGENTS.md` carry the same task and verification-before-archive rules for contributors and agents.

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
