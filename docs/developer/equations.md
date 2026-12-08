# 🧮 Equations internals

:::{admonition} ⚡ TL;DR
`cartapacio.plugins.equations` contains a small lexer, parser, and MathML
renderer. Three adapters connect it to the plugin kernel: an inline delimiter
extension, a `math` fenced renderer, and a `span.math`/`div.math` HTML
transformer.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `MathLexer` | Split a bounded LaTeX subset into tokens |
| `MathParser` | Build allowlisted MathML from the tokens |
| `MathConverter` | Add the MathML wrapper, annotations, and limits |
| `MathDelimiterExtension` | Claim `$...$`, `$$...$$`, `\(...\)`, and `\[...\]` |
| `MathFenceRenderer` | Claim the `math` fenced info string |
| `MathHtmlTransformer` | Replace `span.math` and `div.math` wrappers |
| `EquationsPlugin` | Build the manifest and contributions |

The module does not import GTK and does not execute page scripts.

## 🔤 Delimiter parsing

`MathDelimiterExtension` installs one Markdown-it inline rule before the
backslash escape rule and registers the `math_inline` and `math_display` render
rules. Running before the escape rule is what preserves `\(...\)` and `\[...\]`;
CommonMark normally turns `\(` into a literal `(`. The backtick rule still runs
first, so inline code never becomes an equation. Fenced code is a separate block
token, so it is unaffected as well.

A single `$` must not touch whitespace on either side of the expression. That
keeps ordinary prices such as `costs $5 today` as text. `\$` writes a literal
dollar sign.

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

Inline equations use `display="inline"`. All text is escaped and every MathML
tag comes from the implementation, never from the page.

The HTML transformer leaves already-rendered MathML alone. This matters because
a `span.math` wrapper can contain `\(...\)`: the inline extension renders that
equation first, then the transformer sees the result and does not convert it a
second time.

## 🧪 Tests

```console
hatch test -- tests/unit/test_math_converter.py tests/unit/test_equations_plugin.py
```

:::{admonition} 📌 Remember
Extend the allowlist and the tests together. An unlisted command is an error by
design, not a silent fallback.
:::
