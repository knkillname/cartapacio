# 🧜 Mermaid internals

:::{admonition} ⚡ TL;DR
`cartapacio.plugins.mermaid` registers a widget-fence renderer. The renderer
returns a `WidgetDefinition` with escaped source and the bundled engine as an
app-owned user script.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `MermaidRuntime` | Load and cache the packaged engine |
| `MermaidDiagram` | Build the diagram widget HTML and error callout |
| `MermaidFenceRenderer` | Claim the `mermaid` info string |
| `MermaidPlugin` | Build the manifest and contribution |

The engine lives at `src/cartapacio/resources/mermaid.min.js` with its MIT
license next to it. No Python or Debian dependency is added.

## 🧩 Widget-fence contribution

`WidgetFenceRenderer` is a kernel contribution separate from the inline
`FencedBlockRenderer`. Its output is a GTK-free `WidgetDefinition`:

- stable widget identifier
- title and fixed height
- trusted app-owned HTML
- app-owned user scripts

The preview renderer replaces the fence with a compact fallback card and collects
the widget. `WidgetInlineRenderer` then renders the widget in a hidden app-owned
view, extracts its SVG, and replaces the card with an inert
`data:image/svg+xml` image carrying an **Expand** action. Activating it calls
`PreviewView.open_widget`, which opens the live app-owned widget in the resizable
viewer with zoom and pan. The page preview stays JavaScript-disabled.

## 🛡️ Security settings

The diagram document uses Mermaid with:

```text
startOnLoad: false
securityLevel: "strict"
htmlLabels: false
```

The widget document's CSP blocks network, frames, objects, forms, and remote
assets. Diagram source is HTML-escaped before it reaches the widget. Parse
failures show the source and an error callout.

## 🎨 Themes

The inline diagram script checks the widget document's `dark` class and chooses
Mermaid's `dark` or `default` theme. The widget runtime already provides the
light, dark, and high-contrast document classes.

## 🧪 Tests

```console
hatch test -- tests/unit/test_mermaid_plugin.py tests/ui/test_mermaid.py
```

The UI test renders a real flowchart, an invalid diagram, and the inline card
that opens the larger view.

:::{admonition} 📌 Remember
The engine is injected as an app-owned user script, not inlined into every page.
Keep the source escaped and the security settings strict when extending this
plugin.
:::
