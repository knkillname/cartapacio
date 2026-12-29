# Proposal

## Why

In the Resource Explorer grid card, the `Rename…` and `Delete` action buttons can exceed the card's inner width, especially with longer localized labels or large text, causing controls to spill outside the card border as shown in the reported screenshot.

## What Changes

- Make resource cards shrink-safe and allow action rows to wrap within the card (`min-width: 0`, `flex-wrap: wrap`) so buttons never overflow their container.
- Broaden the responsive grid minimum safely (`minmax(min(220px, 100%), 1fr)`) and give the open-asset button/list layout shrink-safe widths.
- Add a CSS regression assertion covering the wrap/containment rules.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a layout bug fix within the existing Resource Explorer accessibility/usability behavior; `skip_specs: true` applies.

## Impact

- `src/renderer/src/styles/resources.css`
- `tests/component/scenario-caps-resources.test.ts`
