# 🧮 Equations internals

:::{admonition} ⚡ TL;DR
`cartapacio.plugins.equations` contains a small lexer, parser, and MathML
renderer. Two adapters connect it to the plugin kernel: a `math` fenced renderer
and a `span.math`/`div.math` HTML transformer.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `MathLexer` | Split a bounded LaTeX subset into tokens |
| `MathParser` | Build allowlisted MathML from the tokens |
| `MathConverter` | Add the MathML wrapper, annotations, and limits |
| `MathFenceRenderer` | Claim the `math` fenced info string |
| `MathHtmlTransformer` | Replace `span.math` and `div.math` wrappers |
| `EquationsPlugin` | Build the manifest and contributions |

The module does not import GTK and does not execute page scripts.

## 🔤 Supported subset

The parser accepts numbers, identifiers, operators, Greek letters, `\frac`,
`\sqrt`, `^`, `_`, `\text`, `\mathrm`, `\mathbf`, `\mathit`, and a fixed list of
symbols and functions. Everything else raises `MathSyntaxError`.

The allowlist is deliberate. `\href`, `\includegraphics`, `\style`, `\html`, and
unknown commands fail closed, so a page cannot use an equation to add a link,
load an asset, or inject markup.

## 🧩 Output shape

```html
<math xmlns="http://www.w3.org/1998/Math/MathML" display="block" alttext="...">
  <semantics>
    <mrow>...</mrow>
    <annotation encoding="application/x-tex">...</annotation>
  </semantics>
</math>
```

Inline wrappers use `display="inline"`. All text is escaped and every MathML tag
comes from the implementation, never from the page.

## 🧪 Tests

```console
hatch test -- tests/unit/test_math_converter.py tests/unit/test_equations_plugin.py
```

:::{admonition} 📌 Remember
Extend the allowlist and the tests together. An unlisted command is an error by
design, not a silent fallback.
:::
