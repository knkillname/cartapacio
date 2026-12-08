# Spec Delta

## MODIFIED Requirements

### Requirement: Link target classification

Resolving a destination SHALL classify it as a page, asset, directory,
external URL, or broken link. Real pages, assets, and directories SHALL be
matched before page aliases. A page alias SHALL match case-insensitively and SHALL
allow an optional `.md` suffix. A page target SHALL expose its slug, an internal
target SHALL expose its vault path, and a broken target SHALL expose a typed
reason.

#### Scenario: Resolving a relative page

- **WHEN** a page at `Nested/Child` links to `../Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving a root page

- **WHEN** a page links to `/Target.md`
- **THEN** the target is the page `Target`

#### Scenario: Resolving an alias

- **WHEN** no real page matches `start` and a page declares the alias `Start`
- **THEN** the target is the page that owns the alias

#### Scenario: Resolving an asset

- **WHEN** a page links to `assets/pic.png`
- **THEN** the target is an asset at `assets/pic.png`

#### Scenario: Resolving a directory

- **WHEN** a page links to `Projects/`
- **THEN** the target is a directory at `Projects`

#### Scenario: Resolving a missing page

- **WHEN** a page links to `Missing.md`
- **THEN** the target is broken with a missing reason
