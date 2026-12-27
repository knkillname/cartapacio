# Design

## Context

The rewrite targets one TypeScript codebase using an isomorphic core, Electron host, and Vue 3 renderer. Documentation and contributor checks must move from Cargo/rustdoc to Node/TypeScript tools without losing the strictness of the original workflow.

## Decisions

- Use TypeScript strict mode, ESLint, Prettier, `vue-tsc`, and Vitest as the base quality toolchain; `scripts/verify.sh` becomes the single ordered command list shared by local and CI runs.
- Use TSDoc comments and TypeDoc validation for API documentation; representative examples live as compile-checked snippets or focused tests.
- Keep the `docs/` folder as a real Cartapacio documentation notebook validated by a TypeScript integration test using the new core parser/link resolver.
- Keep Ubuntu 26.04 as the reference development image, replacing GTK/Rust packages with Node.js/Electron runtime dependencies, Playwright dependencies, gettext, and dpkg tools.

## Architecture

```mermaid
classDiagram
    class VerificationScript {
      +formatCheck()
      +lint()
      +typecheck()
      +test()
      +build()
      +docsCheck()
      +i18nCheck()
      +openspecValidate()
    }
    class CoreDocumentation {
      +tsdocOverviews()
      +exportedApiDocs()
      +typedocValidation()
    }
    class DocsValidator {
      +scanNotebook()
      +validateFrontMatter()
      +validateHeadings()
      +validateLinks()
    }
    VerificationScript --> CoreDocumentation
    VerificationScript --> DocsValidator
```

The shared verification script depends on the documented core and documentation validator interfaces, keeping one source of truth while each component remains independently testable (SOLID/DRY/KISS).

## Risks

- TypeScript tooling version drift: pin working versions in `package-lock.json`.
- TypeDoc warnings can be noisy for Vue SFCs: validate exported TypeScript API modules and document `.vue` components with clear props/events contracts.
