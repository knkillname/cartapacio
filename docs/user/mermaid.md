# 🧜 Mermaid diagrams

:::{admonition} ⚡ TL;DR
Put a Mermaid diagram in a fenced block labelled `mermaid`. The diagram appears
inline in the page, works offline, and offers an **Expand** button for a larger
interactive view.
:::

## 📝 Write a diagram

````markdown
```mermaid
flowchart LR
  Draft --> Review
  Review --> Publish
```
````

The `mermaid` label is the only requirement. The page format stays ordinary
CommonMark, and other fenced code blocks still render as code.

## 🖼️ How diagrams appear

The fence becomes an inline diagram in the page flow, with an **Expand** button
in its top-right corner. The page embeds the diagram as an inert image, so it
never pushes the reading area aside. The expanded app-owned view runs the
bundled engine in a resizable window. Use its **Zoom in**, **Zoom out**, and
**Fit to window** buttons, the mouse wheel, or `+`/`-` to zoom; drag the diagram
to pan, and press `0` to fit it again.

Diagrams follow the current light, dark, or high-contrast appearance.

## 🛟 When a diagram fails

If Mermaid cannot parse the source, the page keeps a compact fallback card with
an **Open diagram** action. The expanded view shows the original source and a
readable error. Fix the diagram and the preview updates on the next save.

:::{admonition} 💡 Tip
Keep one diagram per fence. If a diagram is hard to read inline, use **Expand**
for the larger interactive view.
:::

## 🔒 Safety and offline use

The Mermaid engine ships inside Cartapacio and runs only in the isolated widget
host. It does not load a remote script, font, or image. HTML labels are disabled
and diagram rendering uses Mermaid's strict security level, so diagram text
cannot become active page markup.

:::{admonition} 📌 Remember
The page preview stays JavaScript-free. The inline diagram is an inert image;
only the app-owned expanded view runs the diagram engine.
:::
