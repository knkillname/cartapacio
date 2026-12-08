# Proposal

## Why

Cartapacio can host plugins but has no way to show mathematical notation.
Readers need equations rendered as accessible MathML without page scripts,
remote fonts, or a new Markdown delimiter.

## What Changes

- Add a built-in `equations` plugin that claims `math` fenced blocks.
- Claim existing raw HTML `span.math` and `div.math` wrappers for inline and
  display equations.
- Add a bounded, GTK-free LaTeX-to-MathML converter with a documented command
  subset.
- Show the equation source and a readable error when conversion fails.
- Reject commands that could escape the math sandbox, such as links, includes,
  styles, and raw HTML.
- Add accessible MathML with the original TeX annotation.
- Style equation output and errors inside the preview without enabling scripts.

## Capabilities

### New Capabilities

- `equations`: The supported equation syntax, server-side MathML output,
  accessibility, error handling, and sandbox restrictions.

### Modified Capabilities

None. The CommonMark page contract and preview security policy stay unchanged.

## Impact

- `src/cartapacio/plugins/equations.py`: converter, fenced renderer, HTML
  transformer, and plugin factory.
- `src/cartapacio/plugins/builtin.py`: enable the equations plugin by default.
- `tests/unit/test_math_converter.py`, `tests/unit/test_equations_plugin.py`, and
  preview tests.
- User and developer documentation plus the changelog.
- No new runtime dependency: the converter is a small in-house parser for the
  documented subset, so Debian packaging stays unchanged.
