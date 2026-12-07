# Proposal

## Why

Cartapacio has a verified GTK binding layer but no runnable entry point. Until the application, window, and command line exist, the project cannot be launched, visually reviewed, or used as the base for later reader and editor changes.

## What Changes

- Add a `CartapacioApplication` (`Adw.Application`) with the application ID `io.github.knkillname.Cartapacio`.
- Add a `CartapacioWindow` (`Adw.ApplicationWindow`) with an `Adw.HeaderBar` and a symbolic `Adw.StatusPage` placeholder titled "Cartapacio" with the guidance "Open a Wiki Folder to begin".
- Add `win.close` (`Ctrl+W`) and `app.quit` (`Ctrl+Q`) actions.
- Add a `python -m cartapacio` entry point.
- Add `--version`, `--help`, `--vault PATH`, and `--debug` command-line options.
- Accept `--vault` and `--debug` now; loading a vault remains in masterplan Change 16, and debug output stays a stored flag until diagnostics need it.
- Add unit tests for command-line parsing, UI tests for the launched window, and a subprocess test for the module entry point.
- Document how to run the shell in the README.

**Out of scope:** vault loading, sidebar, page tree, content header, Flatpak/Meson, settings, and any persisted application state.

## Capabilities

### New Capabilities

- `app-shell`: launchable Adwaita application, primary window, placeholder page, window actions, and command-line options.

### Modified Capabilities

None.

## Impact

- `src/cartapacio/cli.py`: command-line parsing and `CommandOptions`.
- `src/cartapacio/entrypoint.py`: `EntryPoint`, parsing and application startup.
- `src/cartapacio/app.py`: `CartapacioApplication`.
- `src/cartapacio/window.py`: `CartapacioWindow`.
- `src/cartapacio/__main__.py`: module entry point.
- `tests/unit/test_cli.py`, `tests/unit/test_entrypoint.py`, `tests/ui/test_application.py`, and `tests/integration/test_entry_point.py`: new tests.
- `README.md`: run instructions.
- No new dependencies; PyGObject, GTK 4, and libadwaita remain host requirements.
