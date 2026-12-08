# Proposal

## Why

Cartapacio has a long README and two release documents, but no single
documentation site and no changelog. Users have to piece together installation,
usage, security, and packaging from separate files, and maintainers have no
standard record of what changed between releases. A Sphinx site split into a
user guide and a developer guide, a user-facing Keep a Changelog file, and a
defined update rhythm make the project easier to use, verify, and maintain.

## What Changes

- Add `CHANGELOG.md` following Keep a Changelog 1.1.0 and Semantic Versioning,
  with an `Unreleased` section, a complete `0.1.0` entry, and the project's
  emoji-heading convention.
- Write changelog entries for non-technical end users: describe visible
  outcomes and benefits, not classes, files, tests, refactors, or tooling.
- Update the changelog after each `openspec-archive` so archived work is
  recorded under `Unreleased` while it is fresh.
- Add a Sphinx documentation site inside `docs/`, written in MyST Markdown and
  divided into `docs/user/` and `docs/developer/`.
- Apply documentation conventions throughout the site: every heading starts
  with an emoji, and pages use lists, tables, Mermaid diagrams, and admonitions
  (`TL;DR`, warning, tip, `In detail`, remember) so they are easy to scan.
- Update the documentation after each `openspec-apply` for any new or changed
  user or developer behavior, before the change is archived.
- Move the existing release notes and release checklist into the developer
  guide, preserving their content while updating their presentation and links.
- Add a developer maintenance page and OpenSpec apply/archive guidance that
  state both update rules.
- Add a `docs` Hatch environment with Sphinx, MyST, and Mermaid support, and a
  `hatch run docs` task that builds HTML with warnings treated as errors.
- Build the documentation in `hatch run ci` so a broken site fails local CI.
- Add documentation contract tests for changelog format, audience, version
  parity, the user/developer split, heading emoji, required visual elements,
  maintenance guidance, Sphinx configuration, and README links.

## Capabilities

### New Capabilities

- `project-documentation`: The maintained changelog and the user/developer
  Sphinx documentation site, including content coverage, visual conventions,
  the apply/archive update rhythm, build command, and documentation checks.

### Modified Capabilities

None.

## Impact

- `CHANGELOG.md`: new Keep a Changelog file with emoji headings and end-user
  language.
- `openspec/config.yaml`: apply guidance for documentation updates and archive
  guidance for changelog updates.
- `docs/conf.py` and `docs/index.md`: Sphinx configuration and landing page.
- `docs/user/`: installation, usage, and preview-security pages plus a user
  guide index.
- `docs/developer/`: development, verification, packaging, maintenance,
  release-notes, checklist, and changelog pages plus a developer guide index.
- `docs/_build/`: generated HTML, already ignored by git.
- `pyproject.toml`: `docs` Hatch environment with `sphinxcontrib-mermaid`, the
  `docs` task, and the docs build in `hatch run ci`.
- `tests/unit/test_documentation.py`: changelog, structure, style, and
  maintenance contracts.
- `tests/unit/test_release_docs.py`: updated paths and emoji-tolerant headings
  for the moved release documents.
- `README.md`: links to the site, both guides, and the changelog.
- No application behavior, runtime dependency, packaging, or signed `.deb`
  changes.
