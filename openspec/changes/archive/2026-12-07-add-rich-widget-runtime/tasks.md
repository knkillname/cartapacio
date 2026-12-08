# Tasks

## 1. Widget document and policy

- [x] 1.1 Add `WidgetContent` and `WidgetDocument` with a strict widget CSP, theme classes, and a complete HTML document; verify unit tests for policy, themes, and escaping.
- [x] 1.2 Add the fixed height and title contract; verify the document and pane use them.

## 2. App-owned widget pane

- [x] 2.1 Add `WidgetPane` with a separate JavaScript-enabled WebView and hardened settings; verify a widget script runs inside the widget while the page preview stays JavaScript-disabled.
- [x] 2.2 Block link navigation, forms, new windows, storage, WebGL, and WebRTC; verify the policy and settings tests.
- [x] 2.3 Add the readable failure fallback and verify it appears on load failure.
- [x] 2.4 Add the larger-view dialog and accessible labels; verify the action opens it.
- [x] 2.5 Add `WidgetHost` and connect it below the page view; verify it shows and clears widgets.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation for widgets, themes, limits, and security; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-rich-widget-runtime --strict`.

## Workflow follow-up

- Sync the `rich-widgets` delta, then archive the change.
- Add the user-visible widget behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark the runtime done and point at
  `add-mermaid-plugin`.
