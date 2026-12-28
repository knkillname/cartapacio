# Proposal

## Why

The README and public metadata currently describe Cartapacio as a “Markdown notebook.” The product is better positioned as a **personal desktop wiki**: a local-first, folder-based knowledge space with linked pages, backlinks, related pages, search, and a calm desktop experience. Updating the public wording and release metadata makes that positioning clear everywhere users first encounter Cartapacio.

## What Changes

- Lead the README and documentation landing pages with the “personal desktop wiki” positioning and align the folder/Markdown explanation, screenshot copy, and metadata with it.
- Update `package.json`, generated release package metadata, Debian package description, and the localized desktop launcher comment/keywords to describe Cartapacio as a personal desktop wiki.
- Add the positioning term to the translation glossary and refresh all five shipped locale catalogs for the desktop metadata strings.
- Update documentation/contract tests and the README screenshot to match the new positioning while keeping existing notebook/workspace feature terminology and required installer/documentation contracts intact.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is product positioning, README/docs wording, metadata, and localization copy only.

## Impact

- Public docs and metadata: `README.md`, `docs/home.md`, `docs/installation.md`, `docs/user-guide.md`, `docs/development.md`, `docs/development/translation-glossary.md`, `docs/development/spec-parity.md`, `CHANGELOG.md`, `AGENTS.md`, `package.json`, `packaging/debian/control.in`, `packaging/io.github.cartapacio.Cartapacio.desktop.in`, `scripts/package-release.sh`, and the README screenshot.
- Localization: `po/cartapacio.pot` and the five shipped `.po` catalogs for the desktop `Comment` and `Keywords` strings.
- Tests: README/docs contract assertions and localized desktop-entry expectations.
