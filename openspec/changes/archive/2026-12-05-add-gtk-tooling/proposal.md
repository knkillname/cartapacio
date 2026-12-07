# Proposal

## Why

Hatch's isolated environments cannot import the host PyGObject/GTK/libadwaita stack, and strict Pyrefly cannot resolve `gi`. Every later UI change depends on both working, so expose the system GTK binding layer and its type information now.

## What Changes

- Configure the Hatch default and test environments to see the host's system site packages.
- Install `PyGObject-stubs` into the Hatch type-checking environment without pulling PyGObject or pycairo from PyPI.
- Add `cartapacio.bindings`, a small module that pins GTK 4 and libadwaita 1 and exposes `Adw`, `Gio`, and `Gtk`.
- Add a class-based smoke test that imports the bindings and checks the GTK and libadwaita major versions.
- Document the host PyGObject/GTK/libadwaita development requirement in the README.
- Keep PyGObject out of `project.dependencies`; system packages and the future Flatpak runtime supply it.
- **Out of scope:** application windows, CLI options, widgets, Flatpak/Meson packaging, and user-visible behavior. These remain in the next change (Change 02 from the masterplan).

## Capabilities

### New Capabilities

None. This change updates development tooling and adds a binding seam; no spec-level system behavior changes. The change sets `skip_specs: true`.

### Modified Capabilities

None.

## Impact

- `pyproject.toml`: Hatch environment settings for system packages and type-checking stubs.
- `src/cartapacio/bindings.py`: new pinned GI binding module.
- `tests/ui/test_bindings.py`: smoke test for the binding layer.
- `README.md`: host GTK development requirements.
- No runtime dependencies are declared and no user-facing behavior changes.
