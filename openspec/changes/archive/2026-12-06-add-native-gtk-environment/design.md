# Design

## Context

See `proposal.md` for the motivation. The host is Ubuntu 26.10 with Python 3.14.8 and PyGObject 3.57.1. Hatch environments use the host's system site packages, so GI namespaces come from the distro rather than PyPI.

The runtime libraries `libgtksourceview-5-0`, `libwebkitgtk-6.0-4`, `libjavascriptcoregtk-6.0-1`, and `libspelling-1-2` are already installed. Only their GObject-introspection typelibs are missing, so `gi.require_version("GtkSource", "5")`, `WebKit 6.0`, and `Spelling 1` currently fail.

Flatpak and Meson were considered for masterplan Change 03 but rejected: they add a multi-gigabyte SDK and a second build system to a pure-Python application, while the native runtime already has everything except four small typelib packages.

## Goals / Non-Goals

**Goals:**

- Make GtkSourceView 5, WebKitGTK 6.0, and libspelling importable from the Hatch environment.
- Enforce the platform contract with a normal test that runs under `hatch test --cover`.
- Keep Hatch as the only development, test, and run path.
- Bring the local masterplan and HIG brief in line with the native toolchain.

**Non-Goals:**

- Application features, editor/preview/spell-check UI, or changes to `cartapacio.bindings`.
- Flatpak, Meson, `build.sh`, or any artifact installation.
- Native packaging such as a `.deb` or a system-wide install.
- CI setup or a pinned Ubuntu version.

## Decisions

### Native distro typelibs instead of a Flatpak runtime

Install `gir1.2-gtksource-5`, `gir1.2-webkit-6.0`, and `gir1.2-spelling-1` with apt. The runtime libraries are already present, the total download is tiny, and Hatch already consumes system GI packages.

Alternatives considered:

- **Flatpak with the GNOME SDK**: guaranteed library versions, but requires `flatpak-builder`, a runtime/SDK download, a manifest, and a second run command. The SDK was only justified by the missing libraries.
- **Bundling Python wheels**: irrelevant for GI typelibs, which must match the loaded GTK libraries.
- **Meson install**: compiles nothing for this pure-Python app. On Debian, Meson's default `py.get_install_dir()` resolves to `~/.local/lib/python3/dist-packages`, which Python does not search, so it would also need custom path handling.

### A permanent smoke test, not just a README command

Add `tests/ui/test_platform.py` with a class-based test that requires the namespaces and asserts:

- `GtkSource` imports at major version 5.
- `WebKit` requires the `6.0` GI namespace (the library reports major version 2).
- `Spelling` imports and exposes a representative public class such as `Spelling.Checker`.

The test lives beside `test_bindings.py` and follows its class-per-concern style. It does not need a display, matching the existing binding smoke tests.

Alternatives considered:

- **Hatch script or README-only check**: convenient, but not enforced by `hatch test`; a missing typelib would surface only when a later feature imports it.
- **Extend `cartapacio.bindings`**: would make the shell require GtkSourceView/WebKit/libspelling at startup before any feature uses them. Keep the app's import surface narrow.

### Update the plan documents locally

`tmp/cartapacio-masterplan.md` and `tmp/hig-cartapacio-design.md` still describe Flatpak and Meson. Rewrite Change 03 as this native change, remove the `build`/`flatpak-run` shorthand and the Flatpak risk row, and rename Change 42 to native install/packaging (implementation deferred). `tmp/` is gitignored, so these updates keep the working plan coherent but are not part of the committed change artifacts.

## Risks / Trade-offs

- **A contributor without the typelibs sees a collection failure** → README lists the exact apt command, and the test names the missing namespace.
- **Package names differ on other Ubuntu releases** → Document the standard `gir1.2-*` names rather than versions; they are stable across 26.04 and 26.10.
- **WebKitGTK 6.0 is confused with the older WebKit2 4.1 typelib** → The test explicitly requires the `WebKit` namespace at version `6.0`; the GTK3-era `WebKit2` namespace is not accepted.
- **libspelling is optional in the HIG brief** → It is available and small, so include it now; if a future release drops it, only the Spelling test needs revisiting.
- **The apt step needs a password** → Treat it as a documented host prerequisite; verification waits for the user to run it.

## Migration Plan

1. Install the four typelib packages.
2. Add the smoke test and README instructions.
3. Update the masterplan and HIG brief.
4. Run `hatch check`, `hatch test --cover`, and launch the shell.

Rollback is limited to removing the test and documentation changes; the typelib packages can stay installed because they are harmless system libraries.

## Open Questions

- Whether masterplan Change 42 becomes a `.deb`, a `pipx`/system install, or is dropped is deferred to that change.
