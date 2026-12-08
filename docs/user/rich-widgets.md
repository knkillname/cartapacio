# 🧱 Rich widgets

:::{admonition} ⚡ TL;DR
Some built-in extras need a small program to draw or animate content. Cartapacio
runs those widgets in a separate, fixed-size pane, never inside the page itself.
The page preview stays script-free.
:::

## 🖼️ How widgets appear

A widget gets its own pane with a title and a fixed height. A **Open larger**
button shows the same widget in a bigger window. The page does not resize the
pane to fit the widget.

## 🔒 What a widget can and cannot do

| Allowed | Blocked |
| --- | --- |
| Draw inside its own pane | Read the page or the Wiki Folder |
| Use its bundled styles and scripts | Load remote scripts, styles, images, or fonts |
| Follow the light, dark, or high-contrast theme | Open links, forms, or new windows |
| Show a readable fallback when it fails | Use storage, WebGL, WebRTC, or media |

:::{admonition} 💡 Tip
If a widget cannot load, the pane shows a short explanation instead of a blank
rectangle. The rest of the page stays readable.
:::

:::{admonition} 📌 Remember
Widgets are supplied by built-in Cartapacio extras. Third-party widget code is
not part of this release.
:::
