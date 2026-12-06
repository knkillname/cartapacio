# Design

## Context

See `proposal.md` — Why. The repository is a fresh Hatch scaffold:

- `pyproject.toml` declares Python `>=3.8`, a `types` Hatch environment that runs mypy, and coverage configuration that includes tests.
- `src/cartapacio/` contains only `__init__.py` and `__about__.py` (version `0.0.1`).
- `tests/` contains only `__init__.py`.
- Hatch already provides `check` (Ruff + Pyrefly) and `test` (pytest + coverage) environments. They are the only tools this change uses.
- The masterplan (`tmp/cartapacio-masterplan.md`, Change 01) makes this change the gate for all later work, but its original mypy/import-linter commands are superseded by the decisions below.

## Goals / Non-Goals

**Goals:**

- Make `hatch check` and `hatch test --cover` pass on a clean checkout.
- Establish the test layers and pytest markers that later change cards target.
- Record the refactoring and style rules so every future apply follows them.

**Non-Goals:**

- Application behavior, GTK widgets, Flatpak/Meson, CI workflows, or a Python-version matrix.
- Enforcing the GTK-free boundary automatically; MVC separation remains a convention.
- Creating the page/slug/header domain model or empty layer packages.

## Decisions

### Python 3.13 minimum

Set `requires-python = ">=3.13"` and replace the Python classifiers with 3.13 and 3.14. This was chosen explicitly over keeping `>=3.8`, because current tooling and the future GTK stack assume a modern interpreter. The local interpreter is 3.14, which satisfies the target. No Python-version matrix is configured; `hatch test` uses the current interpreter.

### Hatch built-in tooling only

Use the Hatch commands instead of a project `dev` extra:

- `hatch check` runs Ruff and Pyrefly through Hatch's internal environments.
- `hatch check --fix` applies lint and formatting fixes.
- `hatch test --cover` runs pytest through Hatch's test environment and combines/report coverage.

This means no `dev` extra, no direct pytest/ruff/pyrefly dependencies, no import-linter, and no pytest-cov. A dev extra plus direct commands was rejected because it duplicates Hatch's internal environments and installs tools the project does not need at runtime. The existing `[tool.hatch.envs.types]` mypy environment is removed.

### Ruff configuration

Keep Hatch's default Ruff configuration (broad rule set, 120-character line length, absolute imports, test per-file ignores, and `UP` already enabled) and extend it:

```toml
[tool.ruff.lint]
extend-select = ["C4", "PERF", "D", "C90"]

[tool.ruff.lint.pydocstyle]
convention = "numpy"
```

Hatch's defaults do not include the docstring or complexity families, so `D` and `C90` are added explicitly. NumpyDoc is required for every module, package, class, and function, including tests. Ruff's private-access rules (`SLF001`, `PLC2701`) remain enabled even though a leading underscore is documented as "implementation detail subject to change" rather than inaccessible.

### Pyrefly configuration

Add:

```toml
[tool.pyrefly]
preset = "strict"
project-includes = ["src", "tests"]
python-version = "3.13"
search-path = ["src"]
```

Hatch respects an existing `[tool.pyrefly]` section and will not auto-generate its legacy config. Strict mode applies to tests as well, so test classes and methods are annotated.

### Test layers and class-based smoke test

Create `tests/unit`, `tests/domain`, `tests/integration`, and `tests/ui`, each with a documented `__init__.py`. Add `tests/unit/test_smoke.py` with a `TestPackage` class (no `__init__`) and annotated test methods. Because the project rule is "everything in classes", tests use pytest test classes rather than module-level test functions; the `test_*.py` filename remains a pytest convention exception.

`pyproject.toml` configures pytest:

```toml
[tool.pytest.ini_options]
minversion = "8.0"
testpaths = ["tests"]
addopts = "-ra --strict-markers --strict-config"
markers = [
  "unit: isolated, fast tests",
  "domain: pure domain-layer tests",
  "integration: filesystem or external-tool integration tests",
  "ui: tests that need GTK and a display (run under xvfb)",
]
```

Hatch installs the project in the test environment, so no `pythonpath` setting is needed. The layers stay empty until later changes add behavior.

### Coverage gate

Measure the source package only and fail below 90%:

```toml
[tool.coverage.run]
source_pkgs = ["cartapacio"]

[tool.coverage.report]
fail_under = 90
```

Keep the existing branch and parallel settings and the `__about__.py` omission. Excluding tests keeps the percentage focused on product code. The scaffold's smoke test imports the package, so the initial measured source is fully covered and the gate passes. The threshold may be revisited when real behavior lands, but 90% is the starting contract.

### No automated GTK boundary

Drop the import-linter contract, the temporary `import gi` probe, and the empty `cartapacio.domain`/`cartapacio.application` packages. The UI will import `gi` normally; the domain and application layers remain GTK-free by MVC convention. A small AST test was rejected because the project chose convention over a custom checker. Revisit this if GTK imports leak into the logic layers.

### Project-wide apply guidance

Add the following to `openspec/config.yaml` under `operations.apply.guidance` so every future apply inherits it:

- After implementing a change, refactor the code to simplify it as much as possible, then re-run `hatch check` and `hatch test --cover`.
- Use modern Python 3.13 syntax: type unions, `Self`, `match`, list comprehensions, and generators.
- Prefer `itertools`, `functools`, and `operator` over manual loops when it simplifies the code.
- Write pure object-oriented Python following SOLID principles. Put behavior in classes, including tests and entry points; module-level code is limited to imports, constants, and the `if __name__ == "__main__"` dispatch.
- Import CamelCased types and classes directly (`from pathlib import Path`). Never import functions or constants directly; import their module (`import math; math.sin`).
- A leading underscore marks an implementation detail subject to change, not a stable public API. Ruff's private-access rules still apply.
- Do not use underscores in regular module names; express hierarchy with directories and dots. Dunder modules (`__init__.py`, `__about__.py`) and pytest `test_*.py` files are exceptions.

Ruff enforces the naming and import rules it supports; the class-versus-function import rule and SOLID guidance remain review rules.

### Specs skipped

The change updates tooling, tests, and workflow guidance only. No runtime or user-observable behavior changes, so `.openspec.yaml` keeps `skip_specs: true` and no capability spec is created.

## Risks / Trade-offs

- [The 90% gate is easy on a scaffold but may be hard as real code lands] → start at 90% now and revisit the threshold or measured scope when behavior is added.
- [Strict Pyrefly on tests may require annotations and docstrings everywhere] → the smoke test is class-based and fully annotated; later tests follow the same pattern.
- [Hatch's broad default Ruff set may be noisy] → start from Hatch's opinionated defaults and add only `C4`, `PERF`, `D`, and `C90`; tune rules later if they obstruct real work.
- [Everything-in-classes can feel awkward for pytest] → use test classes without `__init__`; module-level code is limited to imports, constants, and the main dispatch.
- [No automated GTK boundary] → rely on MVC review discipline; add a checker only if the convention proves insufficient.
- [Hatch must be installed before the commands work] → document Hatch as a development prerequisite in the README.

## Migration Plan

1. Update `pyproject.toml` metadata and remove the mypy environment.
2. Add the test layers and class-based smoke test.
3. Add Ruff, Pyrefly, pytest, and coverage configuration.
4. Add the project-wide apply guidance and update the README.
5. Run `hatch check`, `hatch check --fix`, and `hatch test --cover`.
6. Rollback is a normal revert; there is no runtime or data migration.

## Open Questions

None.
