# Tasks

## 1. Changelog

- [x] 1.1 Add `CHANGELOG.md` at the repository root with an emoji-led
  `# 📝 Changelog` heading, the Keep a Changelog and Semantic Versioning
  statement, an `Unreleased` section, and a dated `0.1.0` section written for
  non-technical end users. Verify the version and headings with
  `grep -n "^#\\|^## " CHANGELOG.md`.
- [x] 1.2 Add `tests/unit/test_documentation.py` with changelog contract tests
  for the standards, `Unreleased` section, emoji-led headings, version parity
  with `src/cartapacio/__about__.py`, and avoidance of internal jargon. Verify
  with `hatch test tests/unit/test_documentation.py -q`.

## 2. Sphinx Environment

- [x] 2.1 Add `docs/conf.py` with the Cartapacio project metadata, the
  `myst_parser` and `sphinxcontrib.mermaid` extensions, Markdown source
  suffixes, `colon_fence`, `deflist`, `tasklist`, and heading anchors. Verify
  with `hatch run python -c "import runpy; runpy.run_path('docs/conf.py')"`.
- [x] 2.2 Add the `docs` Hatch environment with `sphinx`, `myst-parser`, and
  `sphinxcontrib-mermaid`, its warning-as-error `build` script, and the
  default-environment `docs` task that delegates to it. Verify `hatch env show`
  lists the environment and `hatch run docs:build` runs.
- [x] 2.3 Add `docs/index.md` with an emoji-led overview, requirements, and
  links to the user guide, developer guide, and changelog. Verify
  `hatch run docs:build` produces `docs/_build/html/index.html` without
  warnings.

## 3. User Guide

- [x] 3.1 Add `docs/user/index.md`, `docs/user/installation.md`,
  `docs/user/usage.md`, and `docs/user/preview-security.md` with emoji-led
  headings, a TL;DR or lead paragraph, lists, tables, a Mermaid Wiki Folder
  anatomy diagram, and the warning, tip, `In detail`, and remember admonitions.
  Verify each page has one top-level heading and `hatch run docs:build` remains
  warning-free.
- [x] 3.2 Extend `tests/unit/test_documentation.py` to check the user guide
  pages, emoji-led headings, and the required visual elements. Verify with
  `hatch test tests/unit/test_documentation.py -q`.

## 4. Developer Guide

- [x] 4.1 Move the release notes and checklist to
  `docs/developer/release-notes-0.1.0.md` and
  `docs/developer/release-checklist.md`, add emoji headings and scannable
  admonitions without changing signed facts, and update internal references.
  Update `tests/unit/test_release_docs.py` paths and emoji-tolerant heading
  assertions. Verify with `hatch test tests/unit/test_release_docs.py -q`.
- [x] 4.2 Add `docs/developer/index.md`, `docs/developer/development.md`,
  `docs/developer/verification.md`, and `docs/developer/packaging.md` with
  emoji-led headings, lists, tables, and a Mermaid architecture or release-flow
  diagram. Verify `hatch run docs:build` remains warning-free.
- [x] 4.3 Add `docs/developer/changelog.md` that includes the root
  `CHANGELOG.md` with MyST, and add every developer page to the guide toctree.
  Verify the generated changelog page and toctree entries with
  `hatch run docs:build`.
- [x] 4.4 Extend `tests/unit/test_documentation.py` to check the developer guide
  pages, toctree coverage, Mermaid diagrams, tables, lists, and each required
  admonition label. Verify with `hatch test tests/unit/test_documentation.py -q`.

## 5. Maintenance Workflow

- [x] 5.1 Add `docs/developer/maintaining.md` with emoji-led headings, a
  `TL;DR`, a Mermaid apply/archive workflow diagram, a do/don't table for
  end-user changelog entries, and a documentation checklist. Link it from
  `docs/developer/index.md`. Verify `hatch run docs:build` remains
  warning-free.
- [x] 5.2 Add apply guidance to `openspec/config.yaml` to update `docs/` after
  each `openspec-apply`, and archive guidance to update `CHANGELOG.md` under
  `Unreleased` after each `openspec-archive`, written for non-technical end
  users. Verify the guidance text with
  `grep -n "documentation\\|CHANGELOG" openspec/config.yaml`.
- [x] 5.3 Extend `tests/unit/test_documentation.py` to assert that the
  maintenance page names both triggers and that the OpenSpec config carries both
  guidance entries. Verify with
  `hatch test tests/unit/test_documentation.py -q`.

## 6. README and CI

- [x] 6.1 Add a Documentation section to `README.md` linking to
  `docs/index.md`, `docs/user/index.md`, `docs/developer/index.md`, and
  `CHANGELOG.md`, and update the Release links to the moved developer pages.
  Verify the paths with
  `grep -n "docs/index.md\\|docs/user/index.md\\|docs/developer\\|CHANGELOG.md" README.md`.
- [x] 6.2 Add the documentation build to `hatch run ci` and add the README and
  pyproject contracts to `tests/unit/test_documentation.py`. Verify with
  `hatch run ci`.

## 7. Integration Verification

- [x] 7.1 Run `hatch check` and fix any lint or type errors in the new Python
  and Markdown files. Verify it reports 0 errors.
- [x] 7.2 Run `hatch test --cover` and confirm the full suite passes above the
  90% coverage gate.
- [x] 7.3 Run `hatch run docs` and confirm it writes
  `docs/_build/html/index.html` with no warnings, then run
  `openspec validate add-changelog-and-sphinx-docs --strict`.

## Workflow follow-up

- Archive the change after the project review requirements are satisfied.
- After archive, update `CHANGELOG.md` under `Unreleased` with the user-visible
  result of this change, written for non-technical end users.
