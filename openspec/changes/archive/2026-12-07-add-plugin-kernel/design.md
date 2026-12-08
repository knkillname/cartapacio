# Design

## Context

See `proposal.md` for motivation. The preview pipeline currently has one
`PreviewRenderer` that builds a `MarkdownIt` parser and renders the body into a
fixed self-contained document. `PreviewView` owns that renderer, and the window
passes body text plus appearance flags. There is no extension point, no plugin
registry, and no dynamic discovery.

The kernel must stay GTK-free and must not change the page format. Later changes
in the masterplan need fenced blocks (`math`, `mermaid`), raw HTML classes
(`span.math`), link and heading decoration, front-matter fields, index data,
styles, and UI panels.

## Goals / Non-Goals

**Goals:**

- A small, typed contract that later built-in plugins can use without reopening
  the kernel.
- Deterministic ordering and readable diagnostics.
- Preview output identical to today when the host is empty.
- Failure isolation at contribution granularity.

**Non-Goals:**

- Dynamic discovery, installation, preferences UI, or third-party loading.
- JavaScript widgets or a sandboxed runtime.
- Rewriting links or pages.
- Adding Markdown syntax or new HTML tag vocabularies.

## Decisions

### 1. A separate GTK-free `cartapacio.plugins` package

The API, host, and static built-in registry live in `src/cartapacio/plugins/`.
The host has no GTK imports, so it can be imported and tested in a plain Python
process. `PreviewRenderer` imports the host type, not the other way around; the
preview adapter owns the bridge to `markdown-it`.

Alternative: put the host inside `preview/`. Rejected because later index,
metadata, and panel consumers live outside the preview package.

### 2. Contribution tuples on an immutable plugin value object

A plugin is a frozen dataclass containing its manifest and tuples of
contributions grouped by hook kind. Contribution kinds are protocols with small
methods: fenced renderers expose `info_strings` and `render`, HTML transformers
expose `class_names` and `transform`, and link and heading decorators return an
attribute mapping. Metadata fields, index providers, panel providers, and style
strings are also grouped on the plugin.

Alternative: a single `contribute(registry)` method. Rejected because the host
could not validate or order contributions, and tests would need more setup.

### 3. Markdown-it render rules and one token pass

Fenced blocks use a `fence` render rule that consults the host and falls back to
the stock renderer when no plugin claims the info string. A single core rule
handles raw HTML tokens, link-open tokens, and heading-open tokens, then leaves
untouched tokens exactly as parsed.

Plugin context travels through the `markdown-it` environment mapping, so the
parser is built once and each render receives its own page path and appearance
without rebuilding the parser.

Alternative: post-process the final HTML with regular expressions. Rejected
because it would be fragile across nested markup and could corrupt code blocks.

### 4. Deterministic order and explicit rejection

The host sorts plugins by plugin identifier after registration. A duplicate
identifier or incompatible API major version is rejected with a diagnostic
instead of raising, so one bad built-in cannot stop the application. Runtime
failures are caught per contribution; a fenced renderer failure becomes a visible
inline callout, while decorator failures leave the construct unchanged and add a
diagnostic.

Diagnostics are deduplicated by plugin, severity, and message to avoid growing
without bound during repeated preview refreshes.

### 5. Empty host produces the current document

`PreviewRenderer` keeps a host, but `build_markdown` installs plugin rules only
when the host has relevant contributions, and plugin CSS is appended only when a
plugin contributes it. An empty built-in registry therefore produces the same
Markdown output and base stylesheet as before.

### 6. The built-in registry starts with no plugins

`BuiltInPlugins.host()` returns an empty host in this change. Later changes add
their plugin objects to the same static tuple. This keeps the kernel honest: the
first change proves the contract without shipping a half-finished feature.

## Risks / Trade-offs

- [A plugin rule changes normal Markdown parsing] → Install rules only for
  claimed constructs, keep a single token pass, and run the existing preview
  tests plus the new unknown-fence scenario.
- [Plugin failure HTML becomes an injection path] → Escape the plugin identifier
  and error text, keep the callout class-based, and do not allow plugin input to
  change the CSP.
- [Diagnostics grow during repeated renders] → Deduplicate entries by plugin,
  severity, and message.
- [The API is too small for later features] → Expose all planned hook kinds now,
  even though only preview hooks are exercised in this change.
- [The kernel accidentally depends on GTK] → Extend the existing import-boundary
  test to import every plugin module in a fresh process.
