# Tasks

## 1. Icon assets

- [x] 1.1 Refine the full-colour icon and symbolic variant.
- [x] 1.2 Export 32, 64, 128, and 256 px hicolor PNGs.
- [x] 1.3 Add the `icons` Hatch task for regeneration.

## 2. Metadata

- [x] 2.1 Add screenshots, categories, keywords, VCS URL, and release data to the metainfo.
- [x] 2.2 Add desktop presentation metadata and window-class identity.
- [x] 2.3 Align the About dialog with the metainfo summary and links.

## 3. Tests and verification

- [x] 3.1 Extend `tests/unit/test_metadata.py` for icon sizes, screenshots, releases, categories, and desktop parity.
- [x] 3.2 Add `tests/ui/test_about_identity.py`.
- [x] 3.3 Verify `appstreamcli validate --no-net` and `desktop-file-validate`.
- [x] 3.4 Run `hatch check`, the full suite (614 passed), and coverage (91%).

## Workflow follow-up

- Archive the change after review.
