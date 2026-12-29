# Proposal

## Why

The GitHub Actions Verify job now passes the strict verification suite, but the Playwright Electron smoke suite failed on a clean Ubuntu runner because inline Quick Capture did not restore focus after a successful capture. The input is disabled while capture is pending, and focus restoration raced with the asynchronous enable/render cycle.

## What Changes

- Make inline Productivity Quick Capture restore focus only after the capture request completes, the input is re-enabled, and Vue finishes the next DOM update.
- Make the `captureVersion` watcher skip focus attempts while inline capture is still pending so disabled-state focus calls cannot win the race.
- Strengthen the component test with a delayed capture response that checks focus returns to the field after the input is re-enabled.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is a renderer focus-timing bug fix and test hardening only.

## Impact

- Renderer: `src/renderer/src/components/productivity/ProductivityView.vue`.
- Tests: `tests/component/productivity-ui.test.ts`.
