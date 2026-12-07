# Design

## Context

See `proposal.md` — Why. The repository now has:

- `src/cartapacio/bindings.py`, which pins GTK 4 / libadwaita 1 and exposes `Adw`, `Gio`, and `Gtk`.
- Hatch environments that see the host GTK stack and PyGObject stubs, so `hatch check` and `hatch test --cover` cover GI code.
- A 90% coverage gate on the `cartapacio` source package.
- No application entry point, window, CLI, or production UI code.

The HIG brief requires one primary `Adw.ApplicationWindow`, a header bar, `Ctrl+W`/`Ctrl+Q`, and a symbolic `Adw.StatusPage` for the welcome state. The masterplan card for Change 02 keeps this shell intentionally small; the two-pane layout arrives in Change 16.

## Goals / Non-Goals

**Goals:**

- Provide a small, tested application entry point that later UI changes extend.
- Keep command-line parsing independent of GTK so it stays fast and testable.
- Prove the application lifecycle and window construction in automated tests.
- Match the HIG shell: single window, header bar, welcome placeholder, standard shortcuts.

**Non-Goals:**

- Loading a vault, scanning files, or rendering pages.
- Sidebar, content header, navigation split view, menus, or preferences.
- Persisting window size or the last page.
- Flatpak/Meson packaging or a headless display harness.

## Decisions

### Module layout

```text
src/cartapacio/
  __main__.py      # dispatch only
  cli.py           # CommandLine, CommandOptions (GTK-free)
  entrypoint.py    # EntryPoint: parse CLI, build app, run it
  app.py           # CartapacioApplication
  window.py        # CartapacioWindow
  bindings.py      # existing pinned GI seam
```

`cli.py` does not import GI, so parsing `--version` and `--help` needs no GTK. `entrypoint.py` owns the process-level flow and is testable with an injected application type.

The module is named `app.py`, not `application.py`, because the masterplan reserves `cartapacio.application` for the future non-UI application layer. A module and a package cannot share that name.

### Parse the command line before GApplication sees it

`CommandLine` wraps `argparse.ArgumentParser(prog="cartapacio")` and returns a `CommandOptions` object with `vault: Path | None` and `debug: bool`.

`EntryPoint` parses `sys.argv[1:]`, builds `CartapacioApplication(options)`, then calls `application.run([sys.argv[0]])`. Passing a minimal argv prevents `GApplication` from trying to interpret Cartapacio's options a second time.

`--version` uses `argparse`'s version action and prints `cartapacio <version>` from `cartapacio.__about__.__version__`. `--help` uses the generated usage. Both exit with status 0 before any window is created. Unknown options exit non-zero with the standard usage error.

`--vault` is stored on `CommandOptions` for Change 16. `--debug` is stored for later diagnostics; this change does not change logging behavior. Both are covered by tests at the parsing level, and the UI test confirms they do not alter the placeholder.

Alternatives rejected:

- **`Gio.ApplicationFlags.HANDLES_COMMAND_LINE` with `do_command_line`:** hides parsing inside the GTK lifecycle, is harder to unit test, and mixes concerns before they need to be mixed.
- **Let GApplication parse its own argv:** would duplicate parsing and risk GApplication rejecting Cartapacio-specific options.

### Application lifecycle

`CartapacioApplication` subclasses `Adw.Application` with application ID `io.github.knkillname.Cartapacio`.

- `do_startup` calls `Adw.Application.do_startup(self)`, then registers `app.quit` and sets the `app.quit` (`Ctrl+Q`) and `win.close` (`Ctrl+W`) accelerators. Calling `super().do_startup()` raises `TypeError` in PyGObject, so the explicit base call is required.
- `do_activate` reuses `get_active_window()` and only creates `CartapacioWindow` when none exists, then calls `present()`. Creating a window before the `startup` signal emits `Gtk-CRITICAL`, so the window is never built in `__init__`.
- The constructor accepts an optional `application_id` override. Tests use unique IDs so multiple `GApplication` instances in one pytest process do not collide on the session bus.

Alternative rejected: **a plain `Gtk.Application`** loses libadwaita lifecycle behavior and the Adwaita window/header defaults that every later change depends on.

### Window composition

`CartapacioWindow` subclasses `Adw.ApplicationWindow`:

- Title "Cartapacio", default size 1100×720, resizable by default.
- An `Adw.ToolbarView` with an `Adw.HeaderBar` as the top bar and the welcome `Adw.StatusPage` as content.
- The status page uses the symbolic icon `folder-open-symbolic` (present in the host Adwaita theme), title "Cartapacio", and description "Open a Wiki Folder to begin".
- A `win.close` `Gio.SimpleAction` closes the window. The application owns `app.quit`.

`Adw.ToolbarView` is used instead of a `Gtk.Box` because it gives the header bar its standard placement and background behavior and is the container later header/content changes extend.

The window exposes read-only `header_bar` and `status_page` properties so tests assert the UI without reaching into private attributes under Ruff's private-access rules.

### Tests

- `tests/unit/test_cli.py`: defaults, `--vault`, `--debug`, `--version` output and exit, `--help` contents, unknown option failure.
- `tests/unit/test_entrypoint.py`: injects a recording `CartapacioApplication` subclass to verify options reach the application and its `run` result is returned, without activating a window.
- `tests/ui/test_application.py`: registers and activates the application, then asserts the primary window type, title, default size, header bar, status page title/description, close/quit action presence, and accelerators. UI tests are marked `ui` because they need a display.
- `tests/integration/test_entry_point.py`: runs `python -m cartapacio --version`, `--help`, and an unknown option as subprocesses, asserting output and exit status. These exercise the real module dispatch and keep the CLI acceptance checks automated.

Test applications use `app.register(None)` followed by `app.activate()` so the `startup` signal fires before the window is created.

## Risks / Trade-offs

- [UI tests need a display or compositor] → the host provides one today; masterplan Change 05 adds the xvfb harness. The `ui` marker documents the dependency.
- [Multiple test applications collide on the session bus] → every test passes a unique `application_id`; production keeps the fixed ID.
- [Creating a window before startup emits `Gtk-CRITICAL`] → the application creates windows only in `do_activate`, and tests use `register`/`activate`.
- [PyGObject rejects `super().do_startup()`] → call `Adw.Application.do_startup(self)` explicitly.
- [GApplication may re-parse Cartapacio options] → run the application with `[sys.argv[0]]` only.
- [`--debug` and `--vault` have no visible effect yet] → accepted and stored intentionally; Change 16 consumes `--vault`, and diagnostics can consume `--debug`.
- [A missing symbolic icon would warn at launch] → `folder-open-symbolic` is verified present in the host Adwaita theme.

## Migration Plan

1. Add `cli.py` and its unit tests.
2. Add `app.py`, `window.py`, and `entrypoint.py`.
3. Add the `__main__.py` dispatch.
4. Add UI, entry-point, and subprocess tests.
5. Add README run instructions.
6. Run `hatch check`, `hatch check --fix`, and `hatch test --cover`.
7. Verify `--version`, `--help`, and a manual launch with `Ctrl+W`/`Ctrl+Q`.
8. Rollback is a normal revert; no data or persisted state is involved.

## Open Questions

None.
