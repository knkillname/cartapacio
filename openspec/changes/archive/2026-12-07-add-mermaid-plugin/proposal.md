# Proposal

## Why

The widget runtime can host trusted scripts, but no plugin uses it yet. Mermaid
turns a standard fenced block into a diagram, so pages can explain flows and
sequences without adding a new Markdown delimiter or loading a remote renderer.

## What Changes

- Add a built-in `mermaid` plugin that claims the `mermaid` fenced info string.
- Bundle Mermaid locally and run it only inside the app-owned widget host.
- Extend plugin contributions with a widget-fence renderer, so a fence can
  produce a widget pane instead of inline HTML.
- Render diagrams in a fixed pane with the runtime's larger view.
- Use Mermaid's strict security level and disable HTML labels.
- Map the app appearance to a Mermaid theme.
- Show the diagram source and a readable error when parsing fails.
- Add golden tests for flowcharts, sequence diagrams, invalid syntax, and theme
  changes.

## Capabilities

### New Capabilities

- `mermaid`: The `mermaid` fence contract, bundled runtime, security settings,
  theme mapping, fixed pane, and error behavior.

### Modified Capabilities

- `plugin-system`: The syntax-neutral contribution list now includes widget
  fence renderers, which produce app-owned widget definitions instead of inline
  page HTML.

## Impact

- `src/cartapacio/plugins/mermaid.py`: plugin factory, fence renderer, runtime
  loader, and diagram document.
- `src/cartapacio/resources/mermaid.min.js` and its license: bundled engine.
- `src/cartapacio/plugins/api.py` and `host.py`: widget-fence contribution.
- `src/cartapacio/preview/renderer.py` and `view.py`: collect widgets and show
  them in the runtime.
- `src/cartapacio/preview/widgets.py`: support app-owned user scripts.
- Tests and documentation.
- No new Python or Debian dependency; the JavaScript asset ships in the package.
