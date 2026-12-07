# Tasks

## 1. Command line

- [x] 1.1 Implement `CommandOptions` and `CommandLine` in `src/cartapacio/cli.py` with `--version`, `--help`, `--vault`, and `--debug`, and verify with `hatch run python -c "from cartapacio.cli import CommandLine; print(CommandLine().parse(['--debug']).debug)"`.
- [x] 1.2 Add `tests/unit/test_cli.py` covering defaults, vault parsing, debug parsing, version output and exit status, help contents, and unknown-option rejection, then verify `hatch test --cover` passes and `cli.py` is fully covered.

## 2. Application and window

- [x] 2.1 Implement `CartapacioApplication` in `src/cartapacio/app.py` and `CartapacioWindow` in `src/cartapacio/window.py` with the header bar, welcome status page, close action, quit action, and accelerators, then verify `hatch check` passes and `hatch run python -c "from cartapacio.app import CartapacioApplication; from cartapacio.cli import CommandOptions; print(CartapacioApplication(CommandOptions()).get_application_id())"` prints the application ID.
- [x] 2.2 Add `tests/ui/test_application.py` covering activation, primary-window properties, header bar, placeholder text, close and quit actions, accelerators, and unchanged placeholder with `--vault`/`--debug`, then verify `hatch test --cover` passes.

## 3. Module entry point

- [x] 3.1 Implement `EntryPoint` in `src/cartapacio/entrypoint.py` and the dispatch in `src/cartapacio/__main__.py`, then verify `hatch run python -m cartapacio --version` prints `cartapacio <version>` and exits with status 0.
- [x] 3.2 Add `tests/unit/test_entrypoint.py` with a recording application to verify options reach the application, and `tests/integration/test_entry_point.py` to verify `--version`, `--help`, and unknown options in subprocesses, then verify `hatch test --cover` passes.

## 4. Documentation

- [x] 4.1 Add a README section describing how to run the shell with `hatch run python -m cartapacio`, including the available options, and verify the documented `--version` command output matches the application version.

## 5. Integration verification

- [x] 5.1 Run `hatch check`, `hatch check --fix`, and `hatch test --cover`; verify all pass, no files change after the fix pass, and coverage stays at or above 90%.
- [x] 5.2 Launch `hatch run python -m cartapacio`, confirm one resizable window with the header bar and welcome placeholder, close it with `Ctrl+W`, relaunch and quit with `Ctrl+Q`, and confirm no GTK critical or warning messages appear.

## Workflow follow-up

- Archive the change after review and verification.
- Continue with masterplan Change 03 (Flatpak and Meson) once this change is archived.
