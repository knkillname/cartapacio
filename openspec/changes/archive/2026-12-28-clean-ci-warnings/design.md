# Design

## Context

Prettier 3.10 formats long inline Vue elements by placing closing brackets or tags on continuation lines, while `eslint-plugin-vue`'s recommended `vue/html-indent` and `vue/html-closing-bracket-newline` rules expect single-line closing brackets or multiline child indentation. The warnings are non-fatal locally but create noise in GitHub Actions annotations. GitHub Actions also warns that `actions/checkout@v4` and `actions/setup-node@v4` still declare Node.js 20 runtime metadata even though the workflow pins Node.js 24 for project commands.

## Goals / Non-Goals

**Goals:**

- Eliminate all ESLint Vue template warnings without suppressing rules or adding `prettier-ignore` directives.
- Use Node 24-compatible action majors in both workflows and remove the GitHub Actions deprecation annotation.
- Preserve DOM output, accessibility labels, and workflow behavior exactly.

**Non-Goals:**

- Changing verification commands, dependencies, packaging, or application behavior.
- Changing the global Prettier or ESLint configuration.

## Decisions

- Use multiline child content for the status icon and `v-text` for emoji/task-marker spans where inline text plus multiline attributes exceed the print width; both forms remain stable under Prettier and satisfy `vue/html-closing-bracket-newline`.
- Keep the mnemonic label interpolation on one line so no whitespace is introduced between prefix, underlined access key, and suffix.
- Move the Tasks header visibility predicate into a computed `tasksToggleVisible` alongside `productivityToggleVisible`, matching the existing header-button pattern.
- Reference current action majors that declare `using: node24`: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, and `actions/download-artifact@v8`, preserving the existing inputs.
- Render `MnemonicLabel` with a small Vue render function so inline prefix, underlined mnemonic, and suffix stay adjacent without triggering the Prettier/ESLint template mismatch.
- Add `--max-warnings=0` to the `lint` npm script and assert the Node 24 action majors in the release-readiness workflow test.

```mermaid
flowchart LR
  Templates["Vue templates"] -->|"Prettier + ESLint agreement"| Lint["npm run lint: 0 warnings"]
  Workflows["verify.yml / release.yml"] -->|"Node 24 action majors"| Actions["GitHub Actions: no deprecation"]
```

This follows **DRY** by reusing the existing header visibility computed pattern, **KISS** by fixing only the warned templates and workflow references, and **SOLID** by leaving each component's rendering responsibility unchanged.

## Risks / Trade-offs

- [New action majors could change behavior] -> The workflows use only stable checkout, Node setup with npm cache, and artifact upload/download inputs supported by the new majors; local workflow contract tests still validate the wiring.
- [Moving inline text to `v-text` could change text nodes] -> `v-text` sets the same text content without introducing template whitespace; component and E2E tests verify rendered labels and markers.
