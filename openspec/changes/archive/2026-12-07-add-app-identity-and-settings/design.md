# Design

## Context

See `proposal.md` — Why. The current shell has:

- `src/cartapacio/app.py` with a hard-coded application ID and a window created in `do_activate`.
- `src/cartapacio/window.py` with a hard-coded 1100×720 default size.
- `src/cartapacio/bindings.py`, the pinned GI seam for `Adw`, `Gio`, and `Gtk`.
- UI tests that randomize the application ID and currently never touch settings.
- No `data/` directory, schema, desktop entry, metainfo, or icons.

The host provides `glib-compile-schemas`, `appstreamcli`, and `desktop-file-validate`. Hatch environments already see the host GTK stack; the schema and metadata tools are ordinary system commands run outside Python.

## Goals / Non-Goals

**Goals:**

- One settings seam that the application and window share, testable without writing to the user's real configuration.
- Restore window size/maximized state and apply a persisted appearance preference.
- Ship one validated identity: application code, schema, desktop entry, metainfo, and icons agree on `io.github.knkillname.Cartapacio`.
- Keep the metadata testable from the command line and in pytest.

**Non-Goals:**

- A Preferences UI, last-page restore, sidebar expansion, or schema migration.
- Final icon artwork (masterplan Change 40) or installation into system data directories (Change 42).
- A settings abstraction for future domain code; `settings.py` is a UI-layer adapter.

## Decisions

### Settings seam

Add `src/cartapacio/settings.py`:

```text
class Appearance(StrEnum): FOLLOW_SYSTEM / LIGHT / DARK

class CartapacioSettings:
    SCHEMA_ID = __about__.APPLICATION_ID
    __init__(settings: Gio.Settings | None = None)
    width / height / maximized / appearance / last_vault   (properties)
    set_window_state(width, height, *, maximized)          (write)
```

Production calls `CartapacioSettings()` and gets `Gio.Settings.new(SCHEMA_ID)`. Tests pass a `Gio.Settings` built on a memory backend, so the same class serves both. The application opens the handle on first use, so constructing the application and CLI-only paths never touch GSettings; an injected handle is reused unchanged. `app.py` and `window.py` never call `Gio.Settings` directly.

Alternatives rejected:

- **Direct `Gio.Settings` calls in `app.py`/`window.py`:** duplicates the schema ID, makes tests touch the real backend, and spreads persistence logic.
- **A JSON state file:** loses GSettings schema validation and desktop-tool integration.

### One application ID

Move the ID to `src/cartapacio/__about__.py` as `APPLICATION_ID`. `CartapacioApplication` imports it and re-exports it as a class constant, and metadata tests compare every file against that constant. Desktop, metainfo, schema, and icon files keep literal names because external tools read them; the checker enforces consistency.

### Schema and development discovery

`data/io.github.knkillname.Cartapacio.gschema.xml` uses path `/io/github/knkillname/Cartapacio/` and these keys:

| Key | Type | Default |
|---|---|---|
| `window-width` | `i` | `1100` |
| `window-height` | `i` | `720` |
| `window-maximized` | `b` | `false` |
| `appearance` | `s` (choices) | `'follow-system'` |
| `last-vault` | `s` | `''` |

String defaults must be quoted GVariant text (`<default>'follow-system'</default>`); an unquoted value fails `glib-compile-schemas --strict`.

`glib-compile-schemas --strict data` produces `data/gschemas.compiled`, which is gitignored. Hatch environment variables set `GSETTINGS_SCHEMA_DIR = "{root}/data"` for the default and test environments, and a `schemas` script wraps the compile command. The README documents compiling once before a manual launch.

Tests do not depend on that environment variable. A support class copies the schema XML to a temporary directory, compiles it there, and builds the schema source explicitly:

```python
source = Gio.SettingsSchemaSource.new_from_directory(str(tmp_path), None, True)
schema = source.lookup(__about__.APPLICATION_ID, True)
raw = Gio.Settings.new_full(schema, Gio.memory_settings_backend_new(), None)
```

This keeps tests independent of the host's schema search path and of each other.

### Window state

`CartapacioWindow` takes the `CartapacioSettings` instance:

- On construction it reads width/height and calls `set_default_size`; if `maximized` is true it calls `maximize()` before the application presents the window, avoiding a visible resize.
- It connects to `close-request`. When the window is maximized, it stores only the maximized flag, preserving the previous unmaximized size. Otherwise it stores the current `get_width()`/`get_height()`, falling back to `get_default_size()` when the window was never mapped.
- It returns `False` so the close still proceeds.

The application keeps creating the window in `do_activate`; it passes `self.settings`.

Alternative rejected: **saving on every size change** — more writes, more signal plumbing, and no benefit for a single-window app.

### Appearance

`Appearance` maps to `Adw.ColorScheme`:

| Preference | Colour scheme |
|---|---|
| `follow-system` | `Adw.ColorScheme.DEFAULT` |
| `light` | `Adw.ColorScheme.FORCE_LIGHT` |
| `dark` | `Adw.ColorScheme.FORCE_DARK` |

`CartapacioApplication.do_startup` applies the mapping after `Adw.Application.do_startup(self)`. `FORCE_*` is required so an explicit Light or Dark choice beats the system preference; `PREFER_*` lets the system override the user.

### Metadata and placeholder icons

`data/` contains:

```text
io.github.knkillname.Cartapacio.desktop
io.github.knkillname.Cartapacio.metainfo.xml
io.github.knkillname.Cartapacio.gschema.xml
icons/hicolor/scalable/apps/io.github.knkillname.Cartapacio.svg
icons/hicolor/scalable/apps/io.github.knkillname.Cartapacio-symbolic.svg
```

The desktop entry uses `Exec=cartapacio %U`, `Icon=io.github.knkillname.Cartapacio`, `Terminal=false`, `Type=Application`, one main category (`Office;`), and keywords. The metainfo uses the same ID, a launchable desktop ID, MIT licenses, a developer block, and an OARS content rating. The homepage is `https://github.com/knkillname/cartapacio` and the issue tracker is `https://github.com/knkillname/cartapacio/issues`.

The icons are simple authored SVGs: a folder/page metaphor for the full-colour icon and a monochrome variant with the `-symbolic` suffix. They establish the identity now; Change 40 replaces them with final art.

Alternatives rejected:

- **Reusing `folder-open-symbolic` as the app icon:** not unique and not a full-colour app icon.
- **Installing metadata into the user's data directories in this change:** installation belongs to Change 42; the files and validators are enough here.

### Validation and tests

- `tests/support/settings.py` (new support package): a `MemorySettingsFactory` class that compiles the schema into a temporary directory and returns `CartapacioSettings` backed by a shared memory backend.
- `tests/unit/test_metadata.py`: a `MetadataChecker` class parses the desktop entry (`configparser.RawConfigParser`), schema and metainfo (`xml.etree.ElementTree`), checks the application ID everywhere, and checks the icon files exist and parse as SVG. A temporary broken copy proves mismatches are reported.
- `tests/integration/test_metadata_validation.py`: runs `glib-compile-schemas --strict` on a temporary schema copy, `desktop-file-validate`, and `appstreamcli validate --no-net`; asserts exit status 0. Skips a validator only when its executable is absent.
- `tests/unit/test_settings.py`: defaults and round-trips for every key on the memory backend.
- `tests/unit/test_application.py`: the application opens its settings handle lazily and reuses an injected handle.
- `tests/ui/test_window_state.py`: default size, restored size, save on close, and the maximized-size rule using injected memory settings.
- `tests/ui/test_appearance.py`: mapping for all three preferences, and the application applying it; the global `Adw.StyleManager` is reset after each test.

## Risks / Trade-offs

- [The app starts before the schema is compiled] → `GSETTINGS_SCHEMA_DIR` points at `data/`, `hatch run schemas` compiles it, the README documents the step, and the integration test compiles a temporary copy.
- [Tests see the developer's dconf state] → every settings test uses a memory backend and a temporary schema source.
- [Closing a maximized window overwrites the saved size with the screen size] → store only the maximized flag while maximized; keep the previous width and height.
- [An unmapped window reports zero width/height] → fall back to `get_default_size()` when saving.
- [`appstreamcli` prints informational notes] → assert the exit status, not empty output.
- [Two main desktop categories produce a validation hint] → use one main category.
- [Placeholder icon art ships by mistake] → the icons are explicitly placeholders; Change 40 replaces them with final art, while the metadata URLs are fixed now.
- [Global `Adw.StyleManager` state leaks between tests] → reset it after each appearance test.

## Migration Plan

1. Add `APPLICATION_ID` to `__about__` and update `app.py`.
2. Add `settings.py`, the schema, and the Hatch schema setup.
3. Wire settings into the application and window; add window-state and appearance tests.
4. Add the desktop entry, metainfo, icons, and metadata tests.
5. Update the README and `.gitignore`.
6. Run `hatch check`, `hatch test --cover`, the three validators, and the manual GUI recipe.
7. Rollback is a normal revert; no user data or installed schema is migrated.
