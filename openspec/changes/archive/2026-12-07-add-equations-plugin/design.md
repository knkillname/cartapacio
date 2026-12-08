# Design

## Context

See `proposal.md`. The plugin kernel exposes fenced-block renderers and raw-HTML
class transformers. The preview is JavaScript-free with a strict content security
policy, and the project packages for Debian, so an unmaintained or unpackaged
dependency is a risk.

## Goals / Non-Goals

**Goals:**

- Server-side MathML with no page scripts.
- A documented, predictable LaTeX subset.
- Strong escaping and explicit rejection of sandbox-escape commands.
- Readable errors that keep the source visible.

**Non-Goals:**

- Full TeX or full KaTeX compatibility.
- Client-side rendering or remote MathJax/KaTeX fonts.
- `$...$` or `$$...$$` delimiters.
- Chemical equations, macros, includes, or custom styles.

## Decisions

### 1. A small in-house parser instead of a new dependency

The converter lexes commands and symbols, parses a recursive row/atom grammar,
and emits MathML directly. Every text fragment is escaped, and output tags come
from a fixed allowlist. This avoids a Python dependency that is not available in
Debian and keeps the security surface auditable.

Alternative: `latex2mathml` from PyPI. Rejected because it has no Debian package
in the target archive; vendoring or packaging it would expand this change beyond
equations.

### 2. MathML with source annotation

Each equation becomes:

```html
<math xmlns="http://www.w3.org/1998/Math/MathML" display="block" alttext="...">
  <semantics>
    <mrow>...</mrow>
    <annotation encoding="application/x-tex">...</annotation>
  </semantics>
</math>
```

The `alttext` and annotation preserve the source for assistive technology and
debugging. Inline wrappers use `display="inline"`.

### 3. One converter, two adapters

`MathConverter` owns lexing, parsing, and MathML output. `MathFenceRenderer`
implements the fenced-block hook and `MathHtmlTransformer` implements the
HTML-class hook. Both share error rendering, so a failure looks the same from
either entry point.

The HTML transformer matches only `span` and `div` elements whose class list
contains `math`. It strips `\(...\)` and `\[...\]` delimiters and keeps the rest
of the fragment unchanged.

### 4. Fixed allowlist for commands

The parser recognizes a documented set of symbols, functions, and structural
commands. Unknown commands raise `MathSyntaxError`. Commands that could escape
the sandbox are not in the allowlist, so they fail closed instead of being
silently ignored.

### 5. Errors are part of the page

A failed equation renders a `math-error` callout with the escaped source and the
error message. It does not raise through the plugin host, because a bad equation
is page content, not a broken plugin.

## Risks / Trade-offs

- [The subset is too small for real pages] → Document it, show a clear error, and
  leave a future KaTeX/MathML extension path.
- [A parser bug emits unsafe markup] → Escape every text node and build only
  allowlisted MathML tags; test malicious commands.
- [Regex-based HTML matching misses unusual markup] → Match only the documented
  wrappers and leave everything else untouched; test class variants.
- [Large equations are slow] → The parser is linear in source length; keep the
  existing preview performance budget.
- [MathML rendering differs across engines] → Use standard MathML Core elements
  and semantic annotations.
