# Design

## Context

See `proposal.md` — Why. The repository has a Hatch-only baseline:

- `hatch check` runs Ruff and strict Pyrefly in isolated environments.
- `hatch test --cover` runs pytest in an isolated environment with system packages disabled.
- The host provides PyGObject 3.57.1, GTK 4.24.1, and libadwaita 1.10.0, but Hatch environments cannot see them.
- Pyrefly strict cannot resolve `gi` or `gi.repository` unless type information is installed in its environment.
- The next masterplan change (Change 02) needs to subclass `Adw.Application` and `Adw.ApplicationWindow`.

## Goals / Non-Goals

**Goals:**

- Make the host GTK stack importable from Hatch's default and test environments.
- Make strict Pyrefly understand the GI binding layer.
- Prove the full chain with one fast smoke test before application code lands.
- Keep the work isolated from application behavior.

**Non-Goals:**

- Declaring or building PyGObject from PyPI.
- Adding application windows, CLI options, or user-visible behavior.
- Flatpak, Meson, CI, or a Python-version matrix.
- Adding a headless display harness; that remains in masterplan Change 05.

## Decisions

### Use Hatch system site packages

Set `system-packages = true` on both the default and test environments:

```toml
[tool.hatch.envs.default]
system-packages = true

[tool.hatch.envs.hatch-test]
system-packages = true
```

The default environment is used by `hatch run`, so `hatch run python -m cartapacio` will later see the host GTK stack. The test environment must be configured separately because Hatch's internal `hatch-test` environment does not inherit the setting reliably.

Alternatives rejected:

- **Install PyGObject from PyPI:** the host lacks the development headers for a source build, and `pycairo` fails to build. This belongs to packaging, not the development baseline.
- **Point Hatch at `/usr/bin/python3`:** ties tests to one interpreter and bypasses Hatch's normal Python resolution.
- **Add a `dev` extra:** duplicates Hatch's internal environments and does not give Pyrefly the host GI types.

### Install PyGObject stubs only in the type-checking environment

`PyGObject-stubs 2.20.0` matches the host GTK 4.24.1 and libadwaita 1.10.0 APIs. It depends on PyGObject, so install it without dependencies:

```toml
[tool.hatch.envs.hatch-check-types]
installer = "pip"
post-install-commands = [
  "python -m pip install --no-deps PyGObject-stubs==2.20.0",
]
```

The pip installer is used for this environment so `python -m pip` exists after environment creation. The stubs are type-only; they are not runtime dependencies and are not installed in the test environment.

Alternatives rejected:

- **`ignore-missing-imports`:** simple, but weakens strict checking for every unresolved import and makes all GTK types `Any`.
- **Hard-code `/usr/lib/python3/dist-packages`:** distro- and Python-version-specific; not portable.
- **Vendor the stub tree:** adds megabytes of generated files and a manual update burden.

### Add a pinned bindings module

Create `src/cartapacio/bindings.py`:

```python
"""GTK bindings with pinned library versions."""

import gi

gi.require_version("Adw", "1")
gi.require_version("Gtk", "4.0")

from gi.repository import Adw, Gio, Gtk  # noqa: E402, I001
```

The version pin must run before `gi.repository` imports, which conflicts with Ruff's import-order rules. Keep the suppression local to this one module and document why. Importing `Adw`, `Gio`, and `Gtk` from here gives later modules one stable binding seam and avoids repeating the version pin.

`Gtk` must be pinned because systems may still have GTK 3 installed. `Adw` only has version 1, but pinning it is explicit and safe.

### Test the binding seam, not the application

Add `tests/ui/test_bindings.py` with a class-based smoke test:

- Import `Adw` and `Gtk` from `cartapacio.bindings`.
- Assert GTK major version is 4.
- Assert libadwaita major version is 1.

This test needs the GTK libraries but no display. It lives in the UI layer because it validates the UI stack; it remains fast and runs under the normal `hatch test --cover` command. Coverage of `bindings.py` becomes complete because the test imports the module.

### Keep PyGObject out of project metadata

Do not add PyGObject to `project.dependencies`. The application is a GNOME desktop app; the system or Flatpak runtime supplies PyGObject, GTK, and libadwaita. Adding it now would make every Hatch environment try to build `pycairo` and would block `hatch test` on a stock host.

The README documents the required host packages:

- PyGObject
- GTK 4
- libadwaita

A Debian/Ubuntu package example is acceptable documentation, but the requirement is the libraries, not the package manager.

## Risks / Trade-offs

- [Hatch may use a Python whose ABI does not match the host PyGObject] → the project targets the current interpreter; masterplan Change 03 adds the Flatpak SDK where the stack is guaranteed. Document the system requirement.
- [Stub version drifts from the installed GTK/libadwaita] → pin `PyGObject-stubs==2.20.0` and update it with the platform baseline.
- [`post-install-commands` do not rerun in an existing check-types environment] → remove `hatch-check-types` or recreate the environment after changing the setting.
- [Network is required to install the stubs] → Hatch dependencies already require network on environment creation; no new category of dependency.
- [`system-packages` makes tests depend on the host] → intentional for a GNOME desktop app; Flatpak and CI isolation are later changes.
- [The `noqa` in `bindings.py` could hide unrelated import-order problems] → keep the module minimal and the suppression limited to the two triggered rules.

## Migration Plan

1. Add the Hatch environment settings.
2. Add `src/cartapacio/bindings.py`.
3. Add the bindings smoke test.
4. Update the README development requirements.
5. Run `hatch check`, `hatch check --fix`, and `hatch test --cover`.
6. Verify the bindings import from a Hatch environment.
7. Rollback is a normal revert; no runtime or data migration.

## Open Questions

None.
