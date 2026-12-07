# Design

## Context

See `proposal.md` — Why. The repository already has four test layers and
`tests/support/settings.py` as the precedent for an isolated, class-based test
helper. `pyproject.toml` configures Pyrefly with `search-path = ["src", "."]`,
so `tests.support` imports resolve. UI tests need a display; the project already
documents `xvfb-run` for headless runs. The `--vault` option currently records
`last-vault` but the shell still shows the welcome placeholder until Change 16.

The fixture content must anticipate the page header contract defined in Change
07, the vault tree scanned in Change 09, and the link forms scanned in Change
10. Those changes do not exist yet, so this change publishes the fixture data
and builder without importing any future domain code.

## Goals / Non-Goals

**Goals:**

- One class-based builder for ad-hoc temporary Wiki Folders.
- Checked-in fixture vaults with stable paths for tests, manual UI checks, and
  the later debug CLI.
- Deterministic fixture content and a small inventory test that catches drift.
- A simple fixture refresh command and a documented headless UI path.
- No production behavior change.

**Non-Goals:**

- Parsing pages, scanning vaults, resolving links, or rendering the fixture
  vault; those arrive in Changes 07–16.
- The `cartapacio.debug` CLI; `scan` arrives in Change 09 and `links` in Change
  11.
- A large-vault generator or performance fixtures; those belong to Change 43.
- Packaging fixture data into the installed application.

## Decisions

### Checked-in fixture vaults plus a temporary builder

Keep two kinds of fixtures:

- `tests/fixtures/vaults/basic` and `tests/fixtures/vaults/links` are checked
  into git. They give every developer, manual recipe, and future debug command
  the same stable paths.
- `VaultBuilder` writes disposable vaults into a temporary directory for tests
  that need a clean copy or a custom shape.

A generated-only fixture tree was rejected because a clean checkout would fail
the documented `scan`/`links` commands and manual UI recipe until a setup step
ran. A builder-only approach was rejected because it would duplicate fixture
paths in every test and make manual inspection harder.

### `VaultBuilder` API and deterministic defaults

Place `VaultBuilder` in `tests/support/vault.py`, following the
`MemorySettingsFactory` pattern: a class with a `close()` method and a pytest
fixture that owns its lifetime. The builder uses only the standard library.

The public surface is small:

- `root` — the temporary vault path.
- `add_section(relative_path)` — create a directory.
- `add_page(slug, body, *, created=..., schema_version=1)` — write the
  contract header, H1, and body.
- `add_attachment(owner_slug, filename, data)` — write a file under a page
  namespace.
- `add_raw(relative_path, text)` — write exact content for invalid pages and
  malformed headers.

`CREATED = "2026-01-01T00:00:00Z"` is the fixed default for every generated
page. Tests assert content and structure, never filesystem mtimes. The builder
normalizes no names: callers pass the exact slug or path they want to exercise,
including invalid ones.

### Fixture content

`basic` covers the scanner and tree UI:

```text
basic/
+-- Home.md
+-- 2026_notes.md
+-- diseno.md              (NFC Unicode)
+-- w.md
+-- w/
|   +-- Child.md
|   +-- diagram.png
+-- Projects/              (section: no Projects.md)
|   +-- Roadmap.md
|   +-- roadmap.md         (case variant)
|   +-- Design/
|       +-- Notes.md
+-- My Page.md             (invalid slug)
+-- missing-header.md
+-- malformed.md
+-- newer.md
```

`links` covers the Markdown link scanner and resolver:

```text
links/
+-- Source.md              (inline, image, reference, raw HTML, external,
|                           broken, code span, fenced code)
+-- Target.md
+-- Nested/
|   +-- Child.md           (relative link back to ../Target.md)
+-- assets/
    +-- pic.png
```

The single checked-in attachment is a tiny valid PNG so later preview tests can
load it. Invalid files use raw text on purpose: `My Page.md` has a bad slug,
`missing-header.md` has no front matter, `malformed.md` has broken YAML, and
`newer.md` declares an unsupported schema version.

### Pytest fixtures

Add `tests/conftest.py` with a `vault` fixture that yields a `VaultBuilder` and
closes it after the test. A second helper copies a checked-in fixture into
`tmp_path` when a test needs a mutable copy. This keeps tests that only read the
static vault fast, while tests that modify files never touch the repository.

### `hatch run fixture`

Add a default-environment Hatch script:

```toml
fixture = "rm -rf /tmp/cartapacio-test && cp -a tests/fixtures/vaults/basic /tmp/cartapacio-test"
```

The path is fixed so manual recipes are copy-pasteable. The script is
developer-only and never runs during tests or at application startup. The
checked-in vaults are read-only sources; every manual recipe starts from the
refreshed copy.

### Headless UI path

Document:

```console
xvfb-run -a hatch test tests/ui -q
```

The UI smoke test launches the shell with the `basic` fixture path and checks
that the path is recorded as `last-vault` while the placeholder remains. The
test still uses `MemorySettingsFactory`, so it never touches dconf. No new
Hatch script wraps `xvfb-run`; the command stays explicit and works on a normal
desktop too.

## Risks / Trade-offs

- [Fixture headers drift from Change 07's contract] → keep the header fields in
  one builder constant and add an inventory test that checks the static
  fixtures use the same MIME type, schema version, and `created` format.
- [Case variants fail on case-insensitive filesystems] → the project targets
  Linux; document that the fixture requires a case-sensitive filesystem.
- [`/tmp/cartapacio-test` collides between checkouts] → the path is a
  developer convenience only; each `hatch run fixture` replaces it.
- [Checked-in binary attachment noise] → keep it a tiny 1×1 PNG; the builder
  can create empty files for tests that do not render.
- [Static fixtures duplicate builder output] → the inventory test and shared
  header constants make drift visible; duplication is limited to a few small
  files.
- [`xvfb-run` is missing on some hosts] → document it as a development
  prerequisite alongside the existing GTK packages.

## Migration Plan

1. Add `VaultBuilder` and the `vault` pytest fixture.
2. Add the `basic` and `links` checked-in vaults and the inventory test.
3. Add the `hatch run fixture` script and README commands.
4. Add the UI smoke test with the fixture path.
5. Run `hatch check` and `hatch test --cover`.
6. Rollback is a normal revert; there is no runtime or data migration.

## Open Questions

None.
