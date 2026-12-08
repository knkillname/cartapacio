# Proposal

## Why

Mermaid and future diagram plugins need JavaScript, but the page preview must
stay script-free and keep its strict content security policy. The runtime gives
trusted built-in plugins an app-owned, isolated place to render script-backed
widgets without weakening the page sandbox.

## What Changes

- Add an app-owned rich-widget host with a fixed-height pane and an open-larger
  dialog.
- Run widget documents in a separate WebKit view with JavaScript enabled only
  there, while the page preview keeps JavaScript disabled.
- Give the widget document its own strict content security policy: inline app
  scripts and styles only, no network, no frames, no forms, no remote assets.
- Block link navigation, forms, new windows, storage, WebGL, and WebRTC in the
  widget host.
- Support light, dark, and high-contrast themes.
- Add failure fallbacks, accessible names, and security and behavior tests.
- Document the widget contract and its limits.

## Capabilities

### New Capabilities

- `rich-widgets`: The app-owned widget document, sandbox, fixed pane, larger
  view, theme handling, failure fallback, and accessibility contract.

### Modified Capabilities

None. The page preview keeps its existing JavaScript-free security boundary.

## Impact

- `src/cartapacio/preview/widgets.py`: widget document, pane, host, and larger
  dialog.
- `src/cartapacio/preview/view.py`: host widget panes below the page view.
- Tests for the document policy, theme classes, script execution inside the
  widget, fallback, and the larger view.
- User and developer documentation plus the changelog.
- No new dependency.
