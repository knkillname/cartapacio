# Tasks

## 1. Application identity seam

- [x] 1.1 Add `APPLICATION_ID` to `src/cartapacio/__about__.py`, use it from `src/cartapacio/app.py`, and keep the existing application identity; verify with `hatch test tests/ui/test_application.py -q`.
- [x] 1.2 Confirm no code path still hard-codes a second application ID; verify with `grep -rn "io.github.knkillname.Cartapacio" src/` and `hatch check`.
- [x] 1.3 Correct the `[project.urls]` entries in `pyproject.toml` to `https://github.com/knkillname/cartapacio` for documentation/source and `https://github.com/knkillname/cartapacio/issues` for issues; verify with `grep -n "github.com/knkillname/cartapacio" pyproject.toml` and `hatch check`.

## 2. Settings schema and adapter

- [x] 2.1 Add `data/io.github.knkillname.Cartapacio.gschema.xml` with `window-width`, `window-height`, `window-maximized`, `appearance`, and `last-vault`; verify `glib-compile-schemas --strict data` exits 0.
- [x] 2.2 Add a `schemas` Hatch script, set `GSETTINGS_SCHEMA_DIR` for the default and test environments, and ignore `data/gschemas.compiled`; verify `hatch run schemas` and `hatch run python -c "from gi.repository import Gio; print(Gio.Settings.new('io.github.knkillname.Cartapacio').get_string('appearance'))"` print `follow-system`.
- [x] 2.3 Add `src/cartapacio/settings.py` with the `Appearance` enum and `CartapacioSettings`; verify it reads every default through a memory backend.
- [x] 2.4 Add `tests/support/settings.py` with a memory-settings factory that compiles the schema into a temporary directory; verify a test can build `CartapacioSettings` without touching the host schema path.
- [x] 2.5 Add `tests/unit/test_settings.py` covering defaults, every setter, and the appearance round-trip; verify `hatch test tests/unit/test_settings.py -q`.

## 3. Window state, appearance, and last vault

- [x] 3.1 Pass `CartapacioSettings` into `CartapacioApplication` and `CartapacioWindow`, restore the stored size and maximized state, and save them on `close-request`; verify `hatch test tests/ui/test_window_state.py -q`.
- [x] 3.2 Apply the persisted appearance through `Adw.StyleManager` in `do_startup`; add `tests/ui/test_appearance.py` and verify the three mappings and application behavior.
- [x] 3.3 Store `--vault` in `last-vault` without changing the welcome placeholder; verify with the settings test and `hatch test tests/ui/test_application.py -q`.
- [x] 3.4 Run the window manually, resize it, close, and relaunch to confirm the size is restored; verify no GTK or Adw warnings appear.

## 4. App identity metadata and icons

- [x] 4.1 Add `data/io.github.knkillname.Cartapacio.desktop` with `Exec=cartapacio %U`, the Cartapacio icon, and one main category; verify `desktop-file-validate data/io.github.knkillname.Cartapacio.desktop` exits 0.
- [x] 4.2 Add `data/io.github.knkillname.Cartapacio.metainfo.xml` with the shared ID, launchable desktop ID, licenses, developer, description, content rating, and the project homepage/issue tracker URLs; verify `appstreamcli validate --no-net data/io.github.knkillname.Cartapacio.metainfo.xml` exits 0.
- [x] 4.3 Add the full-colour and symbolic SVGs under `data/icons/hicolor/scalable/apps/`; verify both files parse as SVG and the desktop entry's icon name resolves to the full-colour file.
- [x] 4.4 Add `tests/unit/test_metadata.py` with a checker that compares the application ID across `__about__.py`, schema, desktop entry, metainfo, and icon names, plus a temporary mismatched copy that must fail; verify `hatch test tests/unit/test_metadata.py -q`.
- [x] 4.5 Add `tests/integration/test_metadata_validation.py` that runs the three validators against temporary copies; verify `hatch test tests/integration/test_metadata_validation.py -q`.
- [x] 4.6 Update the README with schema compilation, metadata validation, and identity commands; verify every documented command runs as written.

## 5. Integration checks

- [x] 5.1 Run `hatch check`, `hatch check --fix`, and `hatch test --cover`; fix any findings and verify the coverage gate stays at or above 90%.
- [x] 5.2 Run `glib-compile-schemas --strict data`, `desktop-file-validate data/io.github.knkillname.Cartapacio.desktop`, and `appstreamcli validate --no-net data/io.github.knkillname.Cartapacio.metainfo.xml` against the final files; verify all three exit 0.
- [x] 5.3 Launch `hatch run python -m cartapacio`, confirm the Adwaita shell still starts, and verify the README GUI recipe for size and appearance restoration.
