# Tasks

## 1. Host platform packages

- [x] 1.1 Install `gir1.2-gtksource-5`, `gir1.2-webkit-6.0`, and `gir1.2-spelling-1` with apt (interactive sudo) and verify `hatch run python -c 'import gi; gi.require_version("GtkSource", "5"); gi.require_version("WebKit", "6.0"); gi.require_version("Spelling", "1"); from gi.repository import GtkSource, WebKit, Spelling; print(GtkSource.get_major_version(), WebKit.get_major_version())'` succeeds

## 2. Platform smoke test

- [x] 2.1 Add `tests/ui/test_platform.py` with class-based tests for `GtkSource` 5, `WebKit` 6.0, and `Spelling` 1, and verify `hatch test --cover` passes with coverage at or above 90%

## 3. Documentation and plan

- [x] 3.1 Extend `README.md` with the Ubuntu package list and the stack-verification command, and verify the documented command runs as written
- [x] 3.2 Rewrite masterplan Change 03 and Change 42 and the HIG packaging notes for the native Ubuntu stack, and verify `grep -n "Flatpak\|flatpak\|Meson\|meson" tmp/cartapacio-masterplan.md tmp/hig-cartapacio-design.md` reports no remaining references in those sections

## 4. Integration verification

- [x] 4.1 Run `hatch check`, `hatch test --cover`, and `hatch run python -m cartapacio`; verify all checks pass, all tests pass, and the Adwaita shell still presents its welcome page

## Workflow follow-up

- Archive the change after verification.
