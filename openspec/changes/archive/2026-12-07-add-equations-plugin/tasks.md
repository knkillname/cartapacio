# Tasks

## 1. Converter

- [x] 1.1 Add the lexer, parser, and MathML renderer for numbers, identifiers, operators, Greek letters, fractions, roots, scripts, text, and functions; verify unit tests for each construct.
- [x] 1.2 Add escaping and the command allowlist, rejecting links, includes, styles, raw HTML, and unknown commands; verify malicious-input tests.
- [x] 1.3 Verify MathML includes the namespace, display mode, `alttext`, and TeX annotation.

## 2. Plugin adapters

- [x] 2.1 Add the `math` fenced renderer and verify display MathML in the preview.
- [x] 2.2 Add the `span.math`/`div.math` transformer with delimiter stripping and verify inline and display output.
- [x] 2.3 Add the equation error callout with escaped source and message; verify both adapters.
- [x] 2.4 Register the equations plugin in the built-in registry and verify it is enabled by default.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation for syntax, supported commands, accessibility, and errors; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-equations-plugin --strict`.

## Workflow follow-up

- Sync the `equations` delta, then archive the change.
- Add the user-visible equation behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark equations done and point at
  `add-rich-widget-runtime`.
