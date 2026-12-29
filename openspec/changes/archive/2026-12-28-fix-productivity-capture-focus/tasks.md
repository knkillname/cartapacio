# Tasks

## 1. Focus race fix and regression test

- [x] 1.1 Update `ProductivityView.vue` so inline capture clears text, re-enables the input, awaits `nextTick`, and restores focus only after the input is enabled; guard watcher focus calls while capturing is pending.
- [x] 1.2 Update the inline quick-capture component test to delay capture completion, assert disabled focus behavior while pending, and verify cleared text plus restored focus after resolution; run focused component test and `xvfb-run -a npm run test:e2e`.
- [x] 1.3 Confirm no documentation notebook or spec-level behavior update is required (bug fix only), then run `bash scripts/verify.sh`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit/push the fix. Confirmed: no documentation notebook or spec-level behavior update is required.
