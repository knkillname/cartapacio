# Design

## Context

See `proposal.md`. `EntryPoint` already parses arguments and runs the Adw
application. `python -m cartapacio` worked, but there was no installed command
and no Hatch task named `cartapacio`.

## Decisions

### 1. Console script target

`[project.scripts]` maps `cartapacio` to `cartapacio.__main__:main`. Packaging
installations then provide the command used by the desktop entry.

### 2. Callable main

`__main__.main()` returns `EntryPoint().run(sys.argv[1:])`. The module guard
raises `SystemExit` with that status, while console-script wrappers can call the
function directly.

### 3. Hatch task

The default environment's `cartapacio` script runs `python -m cartapacio
{args}`. The `{args}` placeholder forwards user arguments, so
`hatch run cartapacio --version` and `hatch run cartapacio --vault PATH` behave
like the installed command without requiring an environment reinstall.

### 4. Regression coverage

Unit tests assert the console-script target resolves to callable code, the Hatch
task exists, and `main()` delegates arguments and returns the status.

## Risks / Trade-offs

- **Hatch task and console script share a name** → Hatch runs its task in
  development; installed environments use the console script. Both delegate to
  the same `EntryPoint`.
- **Existing environments need reinstall for the console script** → The Hatch
  task works immediately, and `hatch env prune` picks up the console script.
