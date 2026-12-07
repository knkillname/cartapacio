# Proposal

## Why

Cartapacio will need GtkSourceView 5, WebKitGTK 6, and libspelling for its editor, preview, and spell-checking work, but their GObject-introspection typelibs are missing on the host. The Flatpak/Meson environment planned in masterplan Change 03 exists only to supply those libraries; the host already has the runtime libraries, so a small native install removes the SDK, the bundled Python dependencies, and the second build system.

## What Changes

- Install the missing GI typelibs on the host: `gir1.2-gtksource-5`, `gir1.2-webkit-6.0`, and `gir1.2-spelling-1` (the latter two pull `gir1.2-javascriptcoregtk-6.0`).
- Add a class-based platform smoke test that imports `GtkSource` 5, `WebKit` 6.0, and `Spelling` 1 and checks their versions or representative classes.
- Extend the README's host requirements with the Ubuntu package names and a stack-verification command.
- Replace the Flatpak/Meson plan in `tmp/cartapacio-masterplan.md` and `tmp/hig-cartapacio-design.md` with native Ubuntu GNOME tooling; rewrite masterplan Change 42 as native install/packaging or leave it deferred.
- Keep Hatch as the only development, test, and run path. No Flatpak manifest, no Meson build, no `build.sh`, and no new Python runtime dependencies.

**Out of scope:** application features, editor/preview/spell-check UI, native packaging (`.deb` or system install), and any change to `cartapacio.bindings` or the app code.

## Capabilities

### New Capabilities

None. This change completes host development tooling and verifies it; no spec-level system behavior changes. The change sets `skip_specs: true`.

### Modified Capabilities

None.

## Impact

- `tests/ui/test_platform.py`: new smoke test for GtkSourceView, WebKitGTK, and libspelling.
- `README.md`: Ubuntu platform packages and verification instructions.
- `tmp/cartapacio-masterplan.md` and `tmp/hig-cartapacio-design.md`: remove Flatpak/Meson and describe the native stack.
- Host packages only; `pyproject.toml` dependencies and `src/` remain unchanged.
