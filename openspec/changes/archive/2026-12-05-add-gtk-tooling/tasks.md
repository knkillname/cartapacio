# Tasks

## 1. Hatch GTK environment

- [x] 1.1 Add `system-packages = true` to the default and `hatch-test` Hatch environments, then verify `hatch run python -c "import gi; print(gi.__version__)"` succeeds.
- [x] 1.2 Add the `hatch-check-types` pip installer and `--no-deps` `PyGObject-stubs==2.20.0` post-install command, then verify `hatch env create hatch-check-types` and that the environment reports `PyGObject-stubs` installed.

## 2. GTK binding seam

- [x] 2.1 Add `src/cartapacio/bindings.py` with pinned GTK 4 and libadwaita 1 versions and verify `hatch check` passes.
- [x] 2.2 Add `tests/ui/test_bindings.py` with class-based smoke tests for GTK and libadwaita major versions, then verify `hatch test --cover` passes with full coverage of `bindings.py`.
- [x] 2.3 Document the host PyGObject/GTK/libadwaita development requirement in `README.md`, then verify the documented `hatch run` import command succeeds.

## 3. Integration verification

- [x] 3.1 Run `hatch check`, `hatch check --fix`, and `hatch test --cover`; verify all pass, no files change after the fix pass, and coverage stays at or above 90%.
- [x] 3.2 Verify the bindings import from the Hatch default environment with `hatch run python -c "from cartapacio.bindings import Adw, Gtk; print(Gtk.get_major_version(), Adw.get_major_version())"`.

## Workflow follow-up

- Archive the change after review and verification.
- Continue with masterplan Change 02 (runnable Adwaita shell) once this change is archived.
