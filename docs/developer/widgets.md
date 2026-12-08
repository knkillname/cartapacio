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
| `WidgetDialog` | Larger app-owned view of the same widget |
| `WidgetHost` | Stacks and clears widget panes below the page |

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

`WidgetContent.height` is clamped to a safe fixed range. The pane uses that
height, shows the title, and offers an accessible **Open larger** action. The
larger dialog uses the same document at a larger fixed size. Nothing measures the
page or auto-sizes from widget content.

## 🧪 Tests

```console
hatch test -- tests/unit/test_widget_document.py tests/ui/test_widgets.py
```

:::{admonition} 📌 Remember
The widget runtime is for trusted built-in plugins only. Local plugin widgets
wait for the consent milestone.
:::
