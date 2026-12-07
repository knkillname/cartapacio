# Proposal

## Why

Cartapacio has a working identity baseline, but it lacks the complete GNOME app
identity expected by the app grid, software centers, and the About dialog: raster
icon sizes, AppStream screenshots and releases, matching desktop presentation
metadata, and a test that keeps About in sync with the shipped files.

## What Changes

- Refine the application icon (folder plus bookmark) and export 32, 64, 128, and
  256 px hicolor PNGs from the scalable SVG.
- Add a `hatch run icons` task that regenerates the raster exports.
- Extend the AppStream metainfo with screenshots, categories, keywords, a release
  entry, and a VCS URL.
- Extend the desktop entry with presentation metadata and window-class identity.
- Make the About dialog mirror AppStream name, summary, version, URLs, developer,
  license, and icon.
- Extend the metadata checks for icon sizes, screenshots, releases, categories,
  and desktop/metainfo agreement.
- Add a UI test that compares the About dialog with the metainfo.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-identity`: adds raster icon sizes, AppStream presentation metadata,
  desktop presentation metadata, and About-dialog parity.

## Impact

- `data/` gains hicolor PNGs and screenshot assets.
- `tools/icons.py` regenerates raster icons.
- `CartapacioWindow` About text matches AppStream.
- `tests/unit/test_metadata.py` and a new UI test cover the richer identity.
