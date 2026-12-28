# Proposal

## Why

The current `README.md` is accurate but text-heavy and does not show what Cartapacio looks like. A more visual, scannable landing page with a real application screenshot will help newcomers understand the product and get started faster.

## What Changes

- Capture a real screenshot of the running Cartapacio desktop app (Read view with sidebar, Contents panel, and rendered Markdown features) and add it as a tracked documentation asset.
- Rework `README.md` into a clearer, more visual landing page with an app screenshot, a short product introduction, feature highlights, a concise "notebook is a folder" explanation, and scannable quick-start/development links while preserving required installation commands, flags, architecture notes, documentation links, changelog, and license.
- Keep existing README contract tests green and add checks for the screenshot asset and visual README sections.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this is repository documentation and visual presentation only.

## Impact

- Root documentation: `README.md` and a new screenshot image under `docs/assets/`.
- Tests/artifacts: README documentation contract checks and OpenSpec change artifacts; no application code, packaging, or persistence changes.
