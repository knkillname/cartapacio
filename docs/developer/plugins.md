# 🧩 Plugin kernel

:::{admonition} ⚡ TL;DR
Cartapacio exposes a small, GTK-free plugin contract for built-in extensions. A
plugin can claim an existing fenced info string, decorate raw HTML, links, and
headings, describe front-matter fields, provide indexes, panels, and styles. It
can add inline syntax only through an explicit parser extension, and it cannot
run page scripts or load remote assets.
:::

## 🎯 What the kernel is for

The kernel gives later features one stable place to plug into the preview and
the wiki. Equations, diagrams, tables of contents, backlinks, categories, and
special pages all use the same contract instead of editing the Markdown parser
or the window directly.

Plugins normally work with constructs CommonMark and GFM already produce. A
plugin may register explicit inline syntax when a feature cannot be expressed
with those constructs.

```{mermaid}
flowchart LR
  Page["📄 CommonMark page"] --> Parser["📝 Markdown-it parser"]
  Parser --> Host["🧩 Plugin host"]
  Host --> Preview["👀 Sandboxed preview"]
  Host --> Styles["🎨 Plugin styles"]
  Host --> Data["🗂️ Metadata and indexes"]
  Data --> Panels["🧭 Panels and dialogs"]
```

## 🧱 Contribution kinds

| Contribution | What it does | Syntax impact |
| --- | --- | --- |
| Inline syntax | Registers delimiter rules on the preview parser | Adds explicit syntax, such as math delimiters |
| Fenced block | Renders a claimed info string such as `math` | Reuses an existing fence |
| HTML class | Replaces raw HTML carrying a claimed class | Reuses existing HTML |
| Link decorator | Adds attributes to a standard link | Reuses standard links |
| Heading decorator | Adds attributes or anchors to a heading | Reuses standard headings |
| Metadata field | Describes a front-matter key | Reuses YAML front matter |
| Index provider | Builds derived data from the vault | No page syntax |
| Style contribution | Adds CSS to the preview | No page syntax |
| Panel provider | Offers a UI panel or dialog | No page syntax |

An unknown fenced info string still renders as an ordinary code block. Only an
inline-syntax extension adds a new construct; every other contribution leaves
unclaimed Markdown parsing unchanged.

## ⚙️ Registration and ordering

`cartapacio.plugins.builtin.BuiltInPlugins` is the static registry of plugins
that ship inside the package. The first kernel ships an empty registry; later
changes append their plugin objects to it.

The host sorts plugins by identifier, so the rendered result does not depend on
registration order. A second plugin that reuses an identifier is rejected. A
plugin that declares a different API major version is rejected as well. Both
rejections appear as diagnostics instead of stopping the application.

## 🎛️ Per-vault enablement

A vault stores disabled identifiers under `plugins.disabled` in
`cartapacio.yaml`. Every built-in plugin is enabled by default. The Wiki Folder
Settings dialog writes the list, rebuilds `BuiltInPlugins.host(disabled)`, and
refreshes the current preview without a restart. The same dialog shows current
plugin diagnostics with an explicit empty state.

## 🛡️ Failure isolation and security

Each contribution is called inside a failure boundary. A failing fenced
renderer becomes a visible inline callout that names the plugin and the error.
A failing decorator leaves the construct unchanged. The rest of the page still
renders, and repeated failures are deduplicated in the diagnostics list.

Plugins cannot change the content security policy, enable JavaScript, add remote
assets, or replace page storage. The top-level preview document stays
JavaScript-free. The kernel imports without GTK, Adwaita, WebKit, Gio, GLib, or
GObject, so it can be tested in a plain Python process.

:::{warning}
Built-in plugins are trusted because they ship with the application. Third-party
local plugins are a later milestone and will require explicit consent before
they run.
:::

## 🧪 Testing a contribution

A contribution needs an ordinary unit test. Use a small test plugin with a
manifest, register it in a `PluginHost`, and assert the rendered preview or the
returned contribution. Keep the no-plugin assertions in place so the empty host
stays byte-compatible with the existing preview.

```console
hatch test -- tests/unit/test_plugin_kernel.py tests/unit/test_preview_renderer.py
```

:::{admonition} 📌 Remember
The kernel is an extension surface, not a second document format. If a feature
cannot be expressed with an existing fenced block, HTML class, link, heading, or
front-matter key, prefer keeping it out of the page syntax. Registering a new
inline construct needs an explicit parser extension and a separate design
decision.
:::
