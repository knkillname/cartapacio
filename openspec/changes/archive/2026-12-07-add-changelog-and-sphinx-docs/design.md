# Design

## Context

See `proposal.md` for motivation. `docs/` currently holds two release documents
in Markdown, `README.md` is the only general guide, Sphinx is not installed, and
there is no changelog. The application and package are already signed off at
`0.1.0`, so this change must stay documentation-only.

The documentation must now split into a user guide and a developer guide, use a
scannable visual style, and follow a maintenance rhythm tied to OpenSpec:
documentation updates after `openspec-apply`, changelog updates after
`openspec-archive`.

## Goals / Non-Goals

**Goals:**

- One canonical changelog at the repository root, written for end users.
- A Sphinx site in `docs/` split into `docs/user/` and `docs/developer/`.
- Emoji-led headings and scannable formatting throughout the site and changelog.
- Mermaid diagrams for structure and workflow explanations.
- A documented apply/archive update rhythm, reinforced by OpenSpec guidance and
  contract tests.
- A warning-free build through `hatch run docs`, also exercised by
  `hatch run ci`.
- A README that points to the site, both guides, and the changelog.

**Non-Goals:**

- Hosting or deploying the generated HTML.
- Installing documentation in the `.deb` or rebuilding the signed package.
- Changing application behavior, runtime dependencies, or packaging.
- Converting the existing release documents to reStructuredText.
- Restyling `README.md` with emoji headings; it remains the conventional
  repository and package landing page that links into the guide.
- Fully automating prose quality; tests catch structure and a small jargon list,
  while reviewers judge tone.
- Translating the documentation or adding versioned doc deployments.

## Decisions

### 1. Split the source tree into user and developer guides

The Sphinx source stays rooted at `docs/`:

```text
docs/
  conf.py
  index.md
  user/
    index.md
    installation.md
    usage.md
    preview-security.md
  developer/
    index.md
    development.md
    verification.md
    packaging.md
    maintaining.md
    changelog.md
    release-notes-0.1.0.md
    release-checklist.md
```

`docs/index.md` is a short landing page with two clear paths: **User guide** and
**Developer guide**. Each subdirectory has an `index.md` with its own toctree.
The release notes and checklist move into `docs/developer/` so the guide split
is structural, not just conceptual.

Alternative: keeping all pages flat and splitting only at the toctree level.
Rejected because the user asked for a real division, and directory-level
separation makes ownership and navigation obvious.

### 2. MyST Markdown with Mermaid support

The site uses `myst-parser` with `source_suffix = {".md": "markdown"}`. Existing
release documents stay Markdown, so they render both on the repository host and
in the Sphinx site. The enabled MyST extensions are `colon_fence`, `deflist`,
and `tasklist`, plus `myst_heading_anchors = 3` for stable cross-references.

Mermaid diagrams use `sphinxcontrib.mermaid` with a fenced block:

````markdown
```{mermaid}
flowchart LR
  A --> B
```
````

Alternative: reStructuredText and Graphviz. Rejected because it would rewrite
approved Markdown documents and the user explicitly asked for Mermaid.

Furo provides the modern, responsive theme: light and dark modes, a persistent
navigation sidebar, keyboard navigation, and a search box. The configuration
uses Cartapacio's brand colours, the application icon as the logo and favicon,
and the checked-in application screenshots on the landing page. The default
Alabaster theme was rejected because it looked dated and sparse for an
application guide.

### 3. A detached Hatch environment and a delegating task

`pyproject.toml` gets a `docs` Hatch environment with `sphinx`,
`myst-parser`, and `sphinxcontrib-mermaid`, detached from the default
environment so runtime and test environments stay unchanged. Its `build`
script runs:

```console
sphinx-build -W --keep-going -b html docs docs/_build/html
```

The default environment exposes `docs = "hatch run docs:build"`, so the
requested `hatch run docs` works, while `hatch run docs:build` remains usable on
its own. The docs environment also exposes `serve`, which builds the site first
and then serves it at `http://127.0.0.1:8000` or the port passed as an argument.
`hatch run ci` becomes `hatch check && hatch test --cover && hatch run
docs:build`, making warnings and broken references fail local CI.

Alternative: adding Sphinx to the default or test environment. Rejected because
documentation tooling is not needed to run or test the application.

### 4. Root changelog as the single source of truth

`CHANGELOG.md` follows Keep a Changelog 1.1.0 and Semantic Versioning. It has an
`## 📦 [Unreleased]` section and a `## 🎉 [0.1.0] - 2026-12-07` section with the
release's Added, Changed, Fixed, and Security entries. The emoji is prefixed
without changing the standard `[version] - date` text, so tools and tests can
still parse the version.

`docs/developer/changelog.md` is a small MyST page that includes the root file
with `{include} ../../CHANGELOG.md`, so the site and the repository cannot
diverge. The Sphinx build verifies that the include resolves.

Alternative: duplicating release history in `docs/`. Rejected because two
copies drift.

Alternative: leaving the changelog without emoji headings. Rejected because the
requested convention applies to every heading in the documentation site, and
the changelog is part of that site.

### 5. The changelog speaks to end users and follows the archive

Changelog entries are written for people who use Cartapacio, not for people who
maintain its code. The rules are:

- Describe what the user can now do, see, or rely on.
- Use plain language, present tense, and short sentences.
- Name the visible surface (page, dialog, search, preview) rather than classes,
  modules, files, tests, or tools.
- Leave out internal-only work: refactors, test coverage, CI, linting, and
  dependency bumps that users cannot notice.
- Describe security fixes by user impact and required action, without exploit
  details.
- Group entries under the standard Added, Changed, Deprecated, Removed, Fixed,
  and Security categories.

| ✅ End-user entry | ❌ Internal entry |
| --- | --- |
| Search opens the highlighted result when you press Enter. | Refactored SearchController and raised pytest coverage. |
| Deleted pages can be restored from the completion toast. | Added a LinkRewriter rollback log. |
| Pages with a newer schema open read-only with an explanation. | Added SchemaGuard to the repository adapter. |

After each `openspec-archive`, the user-visible changes from that change go
under `Unreleased`. When a version is released, the accumulated entries move
into a dated section. The maintenance page and OpenSpec archive guidance state
this rule.

A contract test rejects a small list of internal-only terms (`pytest`, `ruff`,
`pyrefly`, `refactor`, `unit test`, `coverage`, `CI`) in the changelog. The list
is deliberately short so it catches tooling jargon without blocking legitimate
user-facing words; reviewers remain responsible for tone.

### 6. Documentation follows every apply

After each `openspec-apply`, before the change is archived, the affected Sphinx
pages are updated for new or changed user and developer behavior. The rule is
reinforced in three places:

1. `openspec/config.yaml` adds apply guidance to update `docs/` and archive
   guidance to update `CHANGELOG.md`.
2. `docs/developer/maintaining.md` explains the workflow, with a Mermaid flow
   and a checklist.
3. Contract tests assert that the config guidance and the maintenance page
   exist and name both triggers.

The workflow is:

```mermaid
flowchart LR
  A[openspec-apply] --> B[Update affected docs]
  B --> C[hatch run docs]
  C --> D[openspec-archive]
  D --> E[Update CHANGELOG Unreleased]
```

The maintenance page also tells contributors what to check: user-visible
behavior, developer commands, diagrams, tables, admonitions, and the
warning-free build.

### 7. Content layout

| Guide | Page | Content |
| --- | --- | --- |
| Landing | `index.md` | Overview, requirements, links to both guides |
| User | `user/index.md` | What the user guide covers |
| User | `user/installation.md` | Native package, development prerequisites, first launch |
| User | `user/usage.md` | Browsing, editing, preview, search, page operations, example wiki |
| User | `user/preview-security.md` | JavaScript, CSP, remote resources, read-only pages |
| Developer | `developer/index.md` | What the developer guide covers |
| Developer | `developer/development.md` | Environment, Hatch tasks, debugging, fixtures |
| Developer | `developer/verification.md` | Checks, tests, coverage, end-to-end, performance |
| Developer | `developer/packaging.md` | Debian build, validation, installed files |
| Developer | `developer/maintaining.md` | Apply/archive rhythm, changelog audience, doc checklist |
| Developer | `developer/release-notes-0.1.0.md` | Existing release notes, restyled |
| Developer | `developer/release-checklist.md` | Existing signed-off checklist, restyled |
| Developer | `developer/changelog.md` | Include of the root changelog |

`README.md` keeps its quick-start role and gains a Documentation section linking
to `docs/index.md`, both guide indexes, and `CHANGELOG.md`.

### 8. Scannable page conventions

Every Markdown heading in `docs/` and `CHANGELOG.md` starts with an emoji. The
guide uses a small, consistent vocabulary:

| Emoji | Use |
| --- | --- |
| 📚 | Index and overview headings |
| 🚀 | Installation and getting started |
| 🧭 | Usage and navigation |
| 🔒 | Preview security |
| 🛠️ | Development setup |
| 🧪 | Verification, tests, and performance |
| 📦 | Packaging and changelog releases |
| 🎉 | Release notes and releases |
| ✅ | Release checklist |
| 📝 | Changelog |
| 🔄 | Maintenance workflow |
| 💡 / ⚠️ / 🔍 / 📌 / ⚡ | Tips, warnings, detail, remember, TL;DR |

Pages use the following building blocks where they help:

- **Lists** for steps, options, and short enumerations.
- **Tables** for commands, requirements, budgets, and comparisons.
- **Mermaid** for the Wiki Folder anatomy, the architecture layers, and the
  documentation/release flow.
- **Admonitions** with these labels:
  - `⚡ TL;DR` for the one-paragraph summary.
  - `⚠️ Warning` for destructive or security-relevant behavior.
  - `💡 Tip` for shortcuts and practical advice.
  - `🔍 In detail` for deeper explanation that can be skipped.
  - `📌 Remember` for facts users must retain.

The MyST `colon_fence` extension enables the readable `:::{admonition}` form.
Each page starts with a TL;DR or a short lead paragraph, keeps sections short,
and uses descriptive headings rather than long prose blocks.

### 9. Contract tests without a Sphinx dependency

`tests/unit/test_documentation.py` reads files as text:

- `CHANGELOG.md` starts with an emoji-led `# 📝 Changelog`, names Keep a
  Changelog and Semantic Versioning, contains an `Unreleased` section, and has
  a released section whose version matches `__about__.__version__`.
- Every heading in `docs/**/*.md` and `CHANGELOG.md` begins with an emoji; the
  test uses `unicodedata.category` on the first character rather than pinning a
  specific emoji.
- The changelog avoids the curated internal-jargon list.
- `docs/conf.py` enables `myst_parser` and `sphinxcontrib.mermaid` and maps
  Markdown source suffixes.
- `docs/index.md` links to both guide indexes and every required page exists
  with an emoji-led top-level heading.
- The site contains at least one Mermaid block, a table, a list, and each
  required admonition label.
- `docs/developer/maintaining.md` documents the apply and archive triggers.
- `openspec/config.yaml` apply guidance names the documentation update and
  archive guidance names the changelog update.
- `pyproject.toml` defines the `docs` environment, uses `sphinx-build -W`, and
  builds docs in `ci`.
- `README.md` links to the site, both guides, and the changelog.

`tests/unit/test_release_docs.py` moves its `CHECKLIST` and `NOTES` constants to
`docs/developer/`, and its heading assertions tolerate the leading emoji.

The real warning-free build stays a Hatch task, not a pytest dependency, so the
test environment does not install Sphinx.

Alternative: running Sphinx inside pytest. Rejected because it would add a large
dependency to the test matrix and slow the suite.

### 10. Keep the signed release record intact

The release notes and checklist content moves and gains emoji headings and
admonitions, but the signed facts, dates, package checksum, and waivers do not
change. The package manifest, Debian files, and application code are untouched,
so the `0.1.0` artifact remains valid. The new documentation is a post-release
addition and does not re-sign the package.

## Risks / Trade-offs

- **Process rules rely on discipline** → `openspec/config.yaml` guidance, the
  maintenance page, and contract tests keep the update rhythm visible at every
  apply and archive.
- **Jargon test false positives** → Keep the forbidden list short and focused on
  internal tooling; reviewers still judge whether an entry belongs.
- **Emoji headings versus Keep a Changelog parsing** → Preserve the
  `[version] - date` text after the emoji, and make the contract tests strip an
  optional leading symbol before parsing the version.
- **MyST include of a file outside `docs/`** → Verify `{include}
  ../../CHANGELOG.md` during implementation. If Sphinx rejects the path, keep
  one source by moving the changelog source or adding a symlink.
- **Mermaid rendering needs JavaScript** → `sphinxcontrib-mermaid` emits a
  diagram container plus a CDN-hosted renderer. The build stays warning-free
  offline; viewing diagrams needs JavaScript and network access. This is
  acceptable for documentation and unrelated to the application preview.
- **Moving release documents breaks links** → Update README, release-note
  references, and `tests/unit/test_release_docs.py` in the same change, and
  build the site to catch stale toctree entries.
- **Nested Hatch invocation in `ci`** → Verify `hatch run docs:build` from the
  default environment. If it conflicts, keep `hatch run docs` as a separate
  release step and document the reason.
- **Strict `-W` build** → Fix warnings rather than relaxing the flag.
- **Style drift** → The emoji, admonition, Mermaid, page-set, and maintenance
  contract tests fail when a page stops following the conventions.
