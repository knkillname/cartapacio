# Tasks

## 1. Fix card action containment and verify

- [x] 1.1 Update `src/renderer/src/styles/resources.css` with shrink-safe item/open/action rules, wrapping action buttons, and safe responsive grid minimum.
- [x] 1.2 Add a regression assertion in `tests/component/scenario-caps-resources.test.ts` verifying the wrapping and `min-width: 0` containment rules.
- [x] 1.3 Run the focused Resource Explorer component/E2E checks and `scripts/verify/verify.sh`, then archive the change and commit/push.

## 2. Documentation and refactor

- [x] 2.1 Confirm no documentation page content change is required (existing Resource Explorer accessibility documentation remains accurate) and record this verification in the change.
- [x] 2.2 Refactor the CSS declarations to avoid duplicated containment rules where possible without changing behavior, re-run focused checks and `scripts/verify/verify.sh`, resolve any verify-change finding, archive, and commit/push.
