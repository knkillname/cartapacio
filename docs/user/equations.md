# 🧮 Equations

:::{admonition} ⚡ TL;DR
Write inline math between `$...$` or `\(...\)`, and display math between
`$$...$$` or `\[...\]`. Cartapacio turns the LaTeX into MathML in the page,
without scripts or remote fonts.
:::

## ✍️ Inline equations

Put an inline equation directly in the sentence:

```markdown
The mass-energy relation is $E = mc^2$.
```

The backslash form works too:

```markdown
The mass-energy relation is \(E = mc^2\).
```

Write a literal dollar sign as `\$`. Inline code spans and fenced code blocks
keep their text unchanged, so a price or a code sample never becomes an
equation.

## 📐 Display equations

Put a display equation between two dollar signs or between `\[` and `\]`:

```markdown
$$
E = mc^2
$$
```

```markdown
\[
E = mc^2
\]
```

The equation is centred and can scroll sideways when it is wider than the page.
Keep the opening and closing delimiters in the same paragraph. A blank line
inside the delimiters ends the paragraph and leaves the equation unrendered.

A fenced block labelled `math` still works and is handy when the equation is
long:

````markdown
```math
E = mc^2
```
````

## 🧱 Raw HTML wrappers

Existing pages can keep their wrappers. The delimiters are optional inside
them, so both of these forms render as before:

```html
The mass-energy relation is <span class="math">\(E = mc^2\)</span>.
```

```html
<div class="math">\[x^2\]</div>
```

## 🔤 Supported notation

| Feature | Examples |
| --- | --- |
| Numbers and letters | `42`, `x`, `mc` |
| Operators | `+ - = < > \times \cdot \pm \leq \geq \neq` |
| Greek letters | `\alpha`, `\beta`, `\pi`, `\Omega` |
| Fractions | `\frac{a}{b}` |
| Roots | `\sqrt{x}` |
| Superscripts and subscripts | `x^2`, `a_i`, `x_i^2` |
| Text | `\text{speed}` |
| Functions | `\sin`, `\cos`, `\log`, `\ln`, `\exp` |
| Common symbols | `\infty`, `\partial`, `\sum`, `\int`, `\to` |

The list is intentionally bounded. A command outside it produces a visible error
instead of a half-rendered equation.

## 🛟 When an equation fails

If the source cannot be converted, Cartapacio shows the original source and a
readable error where the equation would be. Fix the command or notation and the
preview updates on the next save.

:::{admonition} 💡 Tip
Keep equations small and focused. For long derivations, split the work into
several display equations so an error points at a smaller piece.
:::

## 🔒 Safety and accessibility

Equations are converted on the application side and rendered as MathML. The
preview stays JavaScript-free, the strict content policy is unchanged, and no
remote font or script is loaded. The MathML keeps the original TeX as an
annotation and exposes fallback text for assistive technology.

:::{admonition} 📌 Remember
Only the documented LaTeX subset is supported. Links, includes, styles, raw
HTML, and unknown commands are rejected.
:::
