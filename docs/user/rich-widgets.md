# 🧱 Rich widgets

:::{admonition} ⚡ TL;DR
Some built-in extras need a small program to draw or animate content. Cartapacio
shows the widget inline as an inert preview and opens the live widget in a
separate, fixed-size view from its **Expand** action. The page preview stays
script-free.
:::

## 🖼️ How widgets appear

A widget leaves an inline preview in the page flow with an **Expand** action in
its top-right corner. Activating the action opens the live widget in a resizable
app-owned window with zoom, fit, and drag-to-pan controls. If an inline preview
cannot be produced, a compact card with the same action remains. The page never
resizes itself or runs the widget.

## 🔒 What a widget can and cannot do

| Allowed | Blocked |
| --- | --- |
| Draw inside its own view | Read the page or the Wiki Folder |
| Use its bundled styles and scripts | Load remote scripts, styles, images, or fonts |
| Follow the light, dark, or high-contrast theme | Open links, forms, or new windows |
| Show a readable fallback when it fails | Use storage, WebGL, WebRTC, or media |

:::{admonition} 💡 Tip
If a widget cannot load, the opened view shows a short explanation instead of a
blank rectangle. The rest of the page stays readable.
:::

:::{admonition} 📌 Remember
Widgets are supplied by built-in Cartapacio extras. Third-party widget code is
not part of this release.
:::
