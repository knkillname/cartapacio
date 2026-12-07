# Proposal

## Why

`hatch run cartapacio` failed with `cartapacio: not found` because the project
declared no console script and Hatch had no matching script. The desktop entry's
`Exec=cartapacio` had the same latent problem.

## What Changes

- Add a `cartapacio` console script pointing at `cartapacio.__main__:main`.
- Expose a callable `main()` in `__main__.py` that returns the process status.
- Add a Hatch `cartapacio` task so `hatch run cartapacio` works without relying on
  a prior reinstall of the environment.
- Add regression tests for the declared console script and the module main.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: application launch now includes the installed `cartapacio`
  command and the `hatch run cartapacio` task.

## Impact

- `pyproject.toml` gains `[project.scripts]` and the Hatch task.
- `src/cartapacio/__main__.py` gains `main()`.
- `tests/unit/test_entrypoint.py` covers both entry points.
