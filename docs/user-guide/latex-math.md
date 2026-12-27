---
mime: application/x-cartapacio-note
title: LaTeX Math
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - user-guide
---

# LaTeX Math

- **LaTeX Math** is enabled by default and typesets inline `$...$` and display `$$...$$` formulas in Read view; disable it for the active notebook in **Notebook Settings** to treat the delimiters as ordinary text. Formulas are rendered entirely offline in-process by the bundled KaTeX renderer with opaque math output (trust disabled); no network access or external TeX installation is needed.
- Inline formulas flow with surrounding text and display formulas appear centered between blocks without dollar delimiters. Formulas use the active Read-view foreground, inherit the active page background—including named color theme backgrounds—and refresh when the color theme, contrast setting, display scale, page content, or capability toggle changes.
- Supported formulas cover common mathematical TeX syntax (fractions, roots, scripts, sums/integrals, Greek symbols, delimiters, matrices, and standard operators). Full LaTeX document compilation, packages, equation numbering, cross-references, and MathML/HTML export are not supported.
- Math delimiters inside code spans or fenced/indented code blocks stay literal code, and escaped dollars such as `\$5` remain text. With the capability disabled, `$...$` and `$$...$$` remain ordinary Markdown text.
- Malformed, unsupported, or oversized formulas fall back to the original TeX source with the concise notice `Formula could not be rendered`, while the rest of the page keeps rendering. Rendering never modifies the note file or writes cache files inside the notebook.

## Example

Inline formulas flow with surrounding text: $E = mc^2$ and $a^2 + b^2 = c^2$.

Display formulas appear centered between blocks:

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

In Edit view—or with **LaTeX Math** disabled for the notebook in **Notebook Settings**—the same content appears as raw Markdown:

```markdown
Inline formulas flow with surrounding text: $E = mc^2$ and $a^2 + b^2 = c^2$.

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$
```

See also: [Preferences, Capabilities, and Plugins](preferences-and-plugins.md) and [Mermaid Diagrams](mermaid-diagrams.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
