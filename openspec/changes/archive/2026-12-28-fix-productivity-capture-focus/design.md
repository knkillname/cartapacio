# Design

## Context

`ProductivityView` disables the inline capture input while `productivity.submitCapture()` is pending and increments `captureVersion` before the outer submit handler resumes. The watcher and outer handler both called `focusCapture()` via `nextTick`, but the watcher could run while `capturing` was still true and the outer focus callback could attach to a flush scheduled before `capturing=false` updated the DOM. On slower CI runners the input remained unfocused after the toast appeared.

## Goals / Non-Goals

**Goals:**

- Restore deterministic keyboard focus after successful inline capture.
- Keep focus behavior when capture is triggered from another surface while the Productivity view is open.
- Keep pending capture input disabled and preserve existing failure/setup behavior.

**Non-Goals:**

- Changing capture semantics, layout setup, toast, or persistence behavior.
- Changing unrelated focus handling in other dialogs or views.

## Decisions

- In `submitInlineCapture`, await `productivity.submitCapture`, clear the field on success, re-enable the input in `finally`, then `await nextTick()` and focus the input if no layout dialog is open.
- Keep `focusCapture` async with `await nextTick()` and only focus when the field exists and is enabled.
- In the `captureVersion` watcher, clear the inline text and only call `focusCapture` when not currently capturing, avoiding disabled-state focus races.
- Update the component test to use a controlled delayed capture promise, verify the input is disabled while pending, resolve the capture, and confirm the field is cleared and focused afterward.

```mermaid
classDiagram
  class ProductivityView {
    +submitInlineCapture()
    +focusCapture()
    +watchCaptureVersion()
  }
  class CaptureInput {
    +disabledWhilePending()
    +focusAfterEnabled()
  }
  ProductivityView --> CaptureInput : re-enable then nextTick focus
```

The fix follows **SOLID** by keeping focus restoration in the component and capture orchestration in the store; **DRY** by retaining one `focusCapture` helper; and **KISS** by removing the race through explicit post-enable `nextTick` ordering.

## Risks / Trade-offs

- [Delaying focus by one tick could affect rapid keyboard capture] → The toast and capture operation are already asynchronous; one DOM flush later keeps focus ready before the next user input.
- [Watcher and outer handler could both focus] → Duplicate focus on the same enabled input is idempotent and safe.
