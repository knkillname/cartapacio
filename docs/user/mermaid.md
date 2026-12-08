# 🧜 Mermaid diagrams

:::{admonition} ⚡ TL;DR
Put a Mermaid diagram in a fenced block labelled `mermaid`. The diagram appears
in a fixed pane below the page, works offline, and offers an **Open larger** view.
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

The diagram gets a fixed-height pane with its title and an **Open larger**
button. The page does not resize the pane to fit the diagram. Use the larger
view for complex graphs or long sequence diagrams.

Diagrams follow the current light, dark, or high-contrast appearance.

## 🛟 When a diagram fails

If Mermaid cannot parse the source, the pane shows the original source and a
readable error. Fix the diagram and the preview updates on the next save.

:::{admonition} 💡 Tip
Keep one diagram per fence. If a diagram is hard to read in the pane, open the
larger view instead of making the pane taller.
:::

## 🔒 Safety and offline use

The Mermaid engine ships inside Cartapacio and runs only in the isolated widget
host. It does not load a remote script, font, or image. HTML labels are disabled
and diagram rendering uses Mermaid's strict security level, so diagram text
cannot become active page markup.

:::{admonition} 📌 Remember
The page preview stays JavaScript-free. Only the app-owned widget pane runs the
diagram engine.
:::
