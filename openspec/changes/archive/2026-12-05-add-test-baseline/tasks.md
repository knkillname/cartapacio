# Tasks

## 1. Python baseline and test skeleton

- [x] 1.1 Raise `requires-python` to `>=3.13` and replace the Python classifiers with 3.13 and 3.14; verify `hatch project metadata` reports the new requirement and classifiers.
- [x] 1.2 Create `tests/unit`, `tests/domain`, `tests/integration`, and `tests/ui` with documented `__init__.py` files, plus `tests/unit/test_smoke.py` containing a documented, annotated `TestPackage` class with no `__init__`; verify `hatch test` passes and discovers the smoke test.

## 2. Static analysis configuration

- [x] 2.1 Remove the `[tool.hatch.envs.types]` mypy environment, add Ruff `extend-select = ["C4", "PERF", "D", "C90"]` and `[tool.ruff.lint.pydocstyle] convention = "numpy"`, and add NumpyDoc module docstrings to `src/cartapacio/__init__.py` and `src/cartapacio/__about__.py`; verify `hatch check code` passes.
- [x] 2.2 Add `[tool.pyrefly]` with `preset = "strict"`, `project-includes = ["src", "tests"]`, `python-version = "3.13"`, and `search-path = ["src"]`; verify `hatch check types` passes.
- [x] 2.3 Add `[tool.pytest.ini_options]` with `testpaths`, strict options, and the `unit`, `domain`, `integration`, and `ui` markers; verify `hatch test` passes without strict-config warnings.

## 3. Coverage gate

- [x] 3.1 Update coverage to measure `cartapacio` only, remove the test path mapping, and set `fail_under = 90`; verify `hatch test --cover` passes and reports at least 90% for the source package.

## 4. Project-wide apply guidance

- [x] 4.1 Add the post-apply refactor and style rules to `openspec/config.yaml` under `operations.apply.guidance`; verify `openspec validate add-test-baseline --strict` passes and `openspec instructions apply --change add-test-baseline --json` includes the guidance.

## 5. Developer documentation

- [x] 5.1 Add a README Development section documenting the Hatch prerequisite and the `hatch check`, `hatch check --fix`, and `hatch test --cover` commands; verify each command runs as written.

## 6. Integration verification

- [x] 6.1 Run `hatch check`, then `hatch check --fix`, then `hatch check` again; verify all checks pass and only intended formatting changes remain.
- [x] 6.2 Run `hatch test --cover` and verify the tests pass and the 90% source coverage gate is met.
- [x] 6.3 Run `openspec validate add-test-baseline --strict` and verify the change is valid.
