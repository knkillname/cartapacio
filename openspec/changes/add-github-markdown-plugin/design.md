# Design

## Context

Cartapacio parses note bodies with micromark/mdast extensions in the pure core and renders the resulting AST with Vue components in Read view. `Tables` is an existing default-enabled capability, task lists are baseline, and `math`/`mermaid` have their own capabilities. The renderer currently has no cases for GFM strikethrough, autolink literals, footnotes, GitHub alerts, sanitized raw HTML, or emoji shortcodes; raw HTML is displayed as escaped text, and `markdown-notes`/`markdown-links`/`note-editor` currently specify that bare URLs remain plain text.

This change adds a **new notebook-scoped shell plugin** rather than altering the existing capability architecture: the plugin is registered in `SHELL_PLUGINS` with id `github-markdown`, default enabled, and localized label/description. Its resolved active state is passed into the Markdown parsing profile in Read view. Existing `Tables` capability gating and baseline task-list support remain compatible and compose with the new plugin.

## Goals / Non-Goals

**Goals:**

- Deliver a complete, predictable GitHub-style Markdown profile behind the new `github-markdown` plugin, including GitHub alerts and footnotes.
- Keep parsing pure and isomorphic: no Node, Electron, Vue, DOM, or network dependencies in core modules; add GFM parser dependencies only as bundled trusted packages.
- Keep the feature safe by default and allow instant fallback without rewriting note bytes when the plugin is disabled or unavailable.
- Keep existing capabilities, links, images, Page Information, theme/high-contrast/large-text behavior, and 1,000-line source limits intact.

**Non-Goals:**

- GitHub account/platform integrations such as `@mentions`, issue/PR references, reactions, or remote emoji/image services.
- Rendering arbitrary or executable raw HTML, scripts, styles, iframes, forms, or remote media.
- Changing the existing `Tables` capability identifier or baseline task-list parsing.
- Adding third-party plugin loading or network access.

## Decisions

### Plugin registration and feature propagation

Register `github-markdown` in `SHELL_PLUGINS` (`scope: 'notebook'`, `defaultEnabled: true`, `availability: { kind: 'available' }`, label `GitHub Markdown`, description `Render GitHub-flavored Markdown, alerts, footnotes, and safe HTML in Read view`). The resolved active plugin state from `NotebookConfigDto.activePlugins` is converted to a `githubMarkdown: boolean` parser option in `ReadView`/TOC and other core callers that parse with the effective profile. Notebook overrides (`[plugins] github-markdown = false`) and persisted app defaults use the existing feature-resolution pipeline; an unavailable plugin keeps its stored state without activation.

### Pure core GitHub Markdown extension

Create focused core modules under `src/core/document/` (keeping each file below 1,000 lines and documented with TSDoc):

- **GFM extensions:** add bundler-compatible micromark/mdast extensions for strikethrough, autolink literals, and footnotes (or equivalent pure parser implementations) gated by `githubMarkdown`; preserve exact source positions for links/rewrite safety.
- **Alerts:** normalize top-level blockquote alert markers (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) into typed alert AST nodes with block children; unknown markers remain ordinary blockquotes and literal marker text.
- **Sanitized HTML:** parse raw HTML into a restricted AST, allow only a documented safe subset (for example `details`, `summary`, `kbd`, `mark`, `sub`, `sup`, `br`, `hr`, `del`, `s`, `ins`) with minimal safe attributes, reject event handlers/styles/unsafe URL schemes/forms/frames/media/unknown tags, and keep unsupported markup as escaped text. Never use `v-html` or DOM execution for untrusted markup.
- **Emoji shortcodes:** replace known `:shortcode:` tokens with Unicode emoji from a bundled offline map outside code spans/blocks and URLs; unknown shortcodes stay literal; no remote lookup or image requests.
- **Link/rewrite boundaries:** autolink literal nodes carry external URLs/mailto addresses and use existing external-opener allowlisting; they are not treated as relative `.md` rewrite targets. Footnote references/backrefs are internal interactive controls and never become notebook link rewrites.

### Read-view presentation and accessibility

Extend `MarkdownNode.vue` (or small dedicated child components) for `delete`, alert nodes, footnote references/definitions/backrefs, sanitized HTML nodes, and emoji spans. Alerts render as semantic callout blocks with localized titles (`Note`, `Tip`, `Important`, `Warning`, `Caution`), distinct icons and non-color styling, accessible names/roles, and theme/high-contrast/large-text support. Footnotes render numbered references and a footnotes section with keyboard-operable reference/backreference links and accessible labels. Strikethrough uses semantic `<del>`; sanitized HTML uses Vue components/escaped nodes only. Add complete translated strings for all new user-facing labels in `po/cartapacio.pot`, `po/POTFILES`, and every shipped catalog.

### Composition and fallback

The parser keeps `tables`, `math`, `mermaid`, and task-list behavior unchanged. When `github-markdown` is disabled or unavailable, parsing uses the existing options and no new AST nodes are produced: alerts stay ordinary blockquotes with literal marker text, strikethrough/footnotes/emoji shortcodes stay literal text, bare URLs stay plain text, and raw HTML stays escaped text. Toggling the plugin re-renders Read view immediately and never changes note bytes or front matter. Edit view continues to show the exact raw Markdown source.

### Diagram

```mermaid
classDiagram
  class ShellPluginRegistry {
    +github-markdown descriptor
    +defaultEnabled: true
    +scope: notebook
  }
  class MarkdownProfile {
    +githubMarkdown: boolean
    +tables: boolean
    +math: boolean
  }
  class GitHubMarkdownParser {
    +strikethrough()
    +autolinkLiterals()
    +footnotes()
    +normalizeAlerts()
    +sanitizeHtml()
    +resolveEmojiShortcodes()
  }
  class ReadViewRenderer {
    +renderDelete()
    +renderAlert()
    +renderFootnotes()
    +renderSafeHtml()
    +renderEmoji()
  }
  class LinkPolicy {
    +allowExternal()
    +isAutolink()
    +skipRelativeRewrite()
  }
  class DocumentationAndTests {
    +docs/user-guide/github-markdown.md
    +scenario coverage links
    +core/component/e2e/security tests
  }
  ShellPluginRegistry --> MarkdownProfile : activePlugins
  MarkdownProfile --> GitHubMarkdownParser : enables extensions
  GitHubMarkdownParser --> ReadViewRenderer : typed AST
  GitHubMarkdownParser --> LinkPolicy : autolink vs relative links
  ReadViewRenderer --> DocumentationAndTests : verified by
```

The design follows **SOLID** by keeping plugin activation, parsing/sanitization, link policy, and rendering responsibilities separate; **DRY** by reusing the existing parser extension pipeline, link allowlist, theme tokens, and document components instead of adding a second Markdown renderer; and **KISS** by gating one composable profile behind an existing notebook plugin and keeping disabled behavior as the existing path.

## Risks / Trade-offs

- [Parser extensions can conflict with existing table/math/source offsets] → Compose micromark/mdast extensions in one parser pass, preserve source positions, and add offset/golden/rewrite tests for mixed documents.
- [Raw HTML can create XSS/CSP bypasses] → Use a pure allowlist parser/renderer, never `v-html`; reject dangerous tags, attributes, URL schemes, and external loads; add security fixtures.
- [Autolinks may alter existing plain-URL behavior or link rewriting] → Gate them strictly on the active plugin, use external-opener allowlisting, and keep relative-link rewrite logic limited to explicit Markdown links.
- [Alerts/footnotes need localized accessible presentation] → Add complete catalog entries for every shipped locale and keyboard/accessibility/theme tests.
- [Plugin default can change existing test expectations] → Update registry/default tests and add focused fallback tests; preserve explicit existing preferences and `[plugins]` overrides.
