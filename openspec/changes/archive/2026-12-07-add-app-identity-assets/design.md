# Design

## Context

See `proposal.md`. The identity baseline ships a GSettings schema, desktop entry,
AppStream metainfo, scalable full-colour icon, and scalable symbolic icon. The
desktop validation and AppStream validation already run in integration tests.

## Decisions

### 1. One icon source, exported sizes

`data/icons/hicolor/scalable/apps/io.github.knkillname.Cartapacio.svg` remains
the source of truth: a blue rounded tile with a white folder and an orange
bookmark. `tools/icons.py` renders 32, 64, 128, and 256 px PNGs with
`GdkPixbuf` so the icon is crisp outside GNOME's scalable-icon path. The symbolic
variant is a monochrome folder, bookmark, and text lines.

### 2. AppStream is the canonical presentation metadata

The metainfo carries the summary, description, categories (Utility and
TextEditor), keywords, developer, licenses, homepage, issue tracker, VCS URL,
content rating, two 1280×720 screenshots, and a release whose version matches
`__about__.__version__`. The desktop entry repeats the name, summary as Comment,
and the same categories.

### 3. Screenshots are shipped assets with absolute URLs

AppStream requires web URLs for screenshot sources. The files live under
`data/screenshots/` and the metainfo points at their `raw.githubusercontent.com`
locations. The metadata checker maps each URL to its local file and verifies the
PNG dimensions, so the shipped assets cannot drift from the metadata.

### 4. About dialog mirrors metainfo

The About dialog uses the metainfo name and summary, the package version and
application ID, the same homepage and issue tracker, the developer name, and the
MIT license. A UI test reads both sources and compares them.

### 5. Validation layers

- `tests/unit/test_metadata.py` checks cross-file identity and asset structure.
- `tests/integration/test_metadata_validation.py` runs `appstreamcli validate
  --no-net` and `desktop-file-validate`.
- `tests/ui/test_about_identity.py` checks runtime About parity.

## Risks / Trade-offs

- **Screenshot URLs point at `main`** → They resolve once the repository is
  public; local validation never fetches them.
- **Raster exports can drift** → `hatch run icons` regenerates them and the
  metadata test verifies every expected size.
- **Two main categories would duplicate the app** → The desktop entry uses one
  main category (`Utility`) plus the `TextEditor` additional category.
