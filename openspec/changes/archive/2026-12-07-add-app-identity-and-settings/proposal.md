# Proposal

## Why

Cartapacio launches and closes, but it forgets its window state, has no user-facing appearance preference, and carries no desktop identity. Later reader and editor changes will add more persisted state, so the project needs one settings seam and one identity contract now, before those features depend on ad-hoc storage.

## What Changes

- Add a GSettings schema `io.github.knkillname.Cartapacio` with window width, height, maximized state, appearance (`follow-system`, `light`, `dark`), and `last-vault`.
- Apply the appearance preference through `Adw.StyleManager` at startup.
- Restore window size and maximized state on relaunch and save them when the window closes.
- Remember the `--vault` path in `last-vault`; Change 16 consumes it when vault loading exists.
- Add a desktop entry, AppStream metainfo file, and placeholder hicolor app icons (full-colour and symbolic) named after the application ID.
- Set the project homepage, issue tracker, and source URLs to `https://github.com/knkillname/cartapacio`, and use the homepage and issue tracker in the metainfo.
- Compile the schema during development and point Hatch at it; tests use a memory settings backend so they never touch real user configuration.
- Add tests for metadata identity consistency, schema/desktop/metainfo validity, window state restoration, and appearance mapping.
- Document the settings schema and metadata validation commands in the README.

**Out of scope:** last-page restore (needs the reader, Changes 16/19), sidebar expansion state (Change 17), the Preferences UI (Change 24), final icon art (Change 40), and native installation/packaging (Change 42).

## Capabilities

### New Capabilities

- `app-identity`: consistent application ID across code, schema, desktop entry, metainfo, and icons; validated desktop and AppStream metadata; hicolor app icons.

### Modified Capabilities

- `app-shell`: the primary window restores stored size and maximized state, the application applies a persisted appearance preference, and `--vault` remembers the selected folder.

## Impact

- `src/cartapacio/settings.py`: new `CartapacioSettings` wrapper around `Gio.Settings`.
- `src/cartapacio/app.py`: build/inject settings, apply appearance, pass settings to the window.
- `src/cartapacio/window.py`: restore and save size/maximized state.
- `src/cartapacio/__about__.py`: single application-ID constant shared by code and metadata tests.
- `data/`: new schema, desktop entry, metainfo, and hicolor icons.
- `pyproject.toml`: Hatch environment schema path, test environment settings, and corrected project URLs.
- `tests/unit/test_metadata.py`, `tests/unit/test_settings.py`, `tests/unit/test_application.py`, `tests/integration/test_metadata_validation.py`, `tests/ui/test_window_state.py`, `tests/ui/test_appearance.py`, and `tests/support/settings.py`: new tests and settings support.
- `README.md`: development schema and metadata validation notes.
- No new Python dependencies; GSettings, GLib schema tools, AppStream, and desktop-file validation come from the host.
