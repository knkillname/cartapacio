# Tasks

## 1. Entry points

- [x] 1.1 Add a callable `main()` to `cartapacio.__main__`.
- [x] 1.2 Declare the `cartapacio` console script in `pyproject.toml`.
- [x] 1.3 Add the `hatch run cartapacio` task with argument forwarding.

## 2. Verification

- [x] 2.1 Add regression tests for the console-script target, Hatch task, and module main.
- [x] 2.2 Verify `hatch run cartapacio --version` prints `cartapacio 0.0.1`.
- [x] 2.3 Verify `hatch run cartapacio` launches and stays running.
- [x] 2.4 Run `hatch check` and the full suite (616 passed, 91% coverage).

## Workflow follow-up

- Archive the change.
