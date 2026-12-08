# Tasks

## 1. Widget contribution plumbing

- [x] 1.1 Add `WidgetDefinition` and `WidgetFenceRenderer` to the plugin API, add the contribution tuple to `Plugin`, and verify the kernel stays GTK-free.
- [x] 1.2 Add host dispatch for widget fences and verify filtering by info string.
- [x] 1.3 Add `PreviewDocument` and widget collection to the renderer; verify a widget fence becomes a placeholder plus one widget.
- [x] 1.4 Send collected widgets from `PreviewView.show_page` to the widget host; verify the pane appears.
- [x] 1.5 Add `user_scripts` to `WidgetContent` and inject them as WebKit user scripts; verify the widget can call an injected global.

## 2. Mermaid plugin

- [x] 2.1 Bundle `mermaid.min.js` and its license in the package, and add a cached resource loader; verify the package includes the asset.
- [x] 2.2 Add the `mermaid` fence renderer with escaped source, strict security, disabled HTML labels, themes, and an error callout; verify unit tests.
- [x] 2.3 Register the plugin in the built-in registry and verify it is enabled by default.

## 3. Verification and documentation

- [x] 3.1 Add golden tests for a flowchart, a sequence diagram, invalid syntax, and dark/light theme initialization.
- [x] 3.2 Add user and developer documentation for syntax, offline behavior, themes, and limits; verify `hatch run docs`.
- [x] 3.3 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-mermaid-plugin --strict`.

## Workflow follow-up

- Sync the `mermaid` and `plugin-system` deltas, then archive the change.
- Add the user-visible diagram behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark Mermaid done and point at
  `add-table-of-contents`.
