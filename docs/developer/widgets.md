# 🧱 Rich widget runtime

:::{admonition} ⚡ TL;DR
`cartapacio.preview.widgets` owns the app-side widget document, pane, host, and
larger dialog. Widgets run in a separate WebKit view with JavaScript enabled
only there; the page preview remains JavaScript-disabled.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `WidgetContent` | Trusted widget HTML, title, identifier, and fixed height |
| `WidgetDocument` | Complete widget document with its own CSP and theme |
| `WidgetPane` | Fixed pane, hardened WebView, fallback, larger action |
| `WidgetWindow` | Resizable app-owned view with zoom and pan |
| `WidgetInlineRenderer` | Renders a widget to an inert inline SVG image |
| `WidgetHost` | Stacks and clears whole panes when a caller needs several |

## 🛡️ Isolation model

The page preview keeps its existing WebView settings: JavaScript and JavaScript
markup are disabled. Widgets get a different WebView with scripts enabled, but
the widget document carries a strict CSP:

```text
default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';
img-src data:; font-src data:; connect-src 'none'; media-src 'none';
frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

The pane also disables local storage, HTML5 databases, WebGL, WebRTC, and media.
Link clicks, forms, and new windows are blocked. The widget cannot reach the
page, the vault, or the network.

## 📐 Pane contract

`WidgetInlineRenderer` renders each widget once in a hidden app-owned WebKit
view, extracts its SVG, and embeds it in the page as an inert
`data:image/svg+xml` image. The widget document carries a render marker for the
widget id and appearance; extraction ignores any SVG until that marker matches,
so a reused sandbox never returns the previous page's diagram or theme. The
inline figure carries an **Expand** action. Activating it calls
`PreviewView.open_widget`, which opens the live widget in the resizable
`WidgetWindow`. `WidgetContent.height` is clamped to a safe fixed range and used
as the pane's minimum height. Nothing measures the page or auto-sizes from
widget content.

The expanded window loads the widget document with the interactive viewer: a
viewport, a translated canvas whose SVG dimensions follow the zoom level, and
app-owned scripts for wheel and keyboard zoom, pointer drag-to-pan, and
fit-to-window. Its header bar provides Zoom in, Zoom out, and Fit to window
actions. Resizing the window preserves the current zoom and pan; **Fit to
window** recentres the content. Resizing the SVG instead of scaling a
composited layer keeps diagram text and strokes vector-crisp at every zoom.

## 🧪 Tests

```console
hatch test -- tests/unit/test_widget_document.py tests/ui/test_widgets.py
```

:::{admonition} 📌 Remember
The widget runtime is for trusted built-in plugins only. Local plugin widgets
wait for the consent milestone.
:::
