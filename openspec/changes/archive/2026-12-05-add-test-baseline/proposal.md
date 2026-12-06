# Proposal

## Why

The Hatch scaffold has no automated lint, type-check, test, or coverage gates. Every later change depends on those checks, so adding them now keeps the incremental GTK work verifiable. This change also records project-wide apply guidance for post-apply refactoring and code style.

## What Changes

- Raise the supported Python baseline from `>=3.8` to `>=3.13` and update the classifiers to 3.13 and 3.14.
- Use Hatch's built-in tooling only:
  - `hatch check` for Ruff and Pyrefly.
  - `hatch check --fix` for lint and formatting fixes.
  - `hatch test --cover` for pytest and coverage.
- Remove the existing mypy `types` Hatch environment; do not add a `dev` extra, import-linter, or pytest-cov.
- Configure Ruff by extending Hatch's default rule set with `C4`, `PERF`, `D`, and `C90`; use NumpyDoc docstrings everywhere, including tests, and keep Ruff's private-access rules.
- Configure Pyrefly with the `strict` preset on `src` and `tests`.
- Add pytest configuration and `tests/unit`, `tests/domain`, `tests/integration`, and `tests/ui` layers, with a class-based package smoke test.
- Configure coverage for the `cartapacio` source package only, with a 90% failure gate.
- Add project-wide apply guidance in `openspec/config.yaml` for post-apply simplification, modern Python 3.13 idioms, object-oriented/SOLID code, import style, underscore meaning, and module naming.
- Document `hatch check`, `hatch check --fix`, and `hatch test --cover` in the README.
- No automated GTK-free boundary check; the domain/application/UI separation is an MVC convention.
- **Out of scope:** application features, GTK widgets, Flatpak/Meson, CI services, and packaging changes.

## Capabilities

### New Capabilities

None. This is a tooling, test-infrastructure, and workflow-guidance change with no spec-level system behavior, so the change sets `skip_specs: true`.

### Modified Capabilities

None.

## Impact

- `pyproject.toml`: Python metadata, Ruff, Pyrefly, pytest, and coverage configuration; remove the mypy environment.
- `openspec/config.yaml`: project-wide apply guidance for refactoring and code style.
- `tests/`: four test layers and a class-based smoke test.
- `README.md`: Hatch development and verification commands.
- No runtime dependencies, public APIs, or user-facing behavior change.
