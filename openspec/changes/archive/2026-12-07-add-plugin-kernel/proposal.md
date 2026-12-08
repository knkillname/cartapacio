# Proposal

## Why

Cartapacio has no extension point, so every future rich-content or
wiki-navigation feature would otherwise edit the preview renderer and window
directly. A small, syntax-neutral plugin kernel gives those features one stable
contract, keeps the Markdown format unchanged, and isolates plugin failures from
the reading experience.

## What Changes

- Add a GTK-free plugin package with `PluginManifest`, `PluginHost`,
  `PluginContext`, protocols, and an API version.
- Add a static built-in plugin registry. Dynamic discovery stays out of scope.
- Expose syntax-neutral contributions for fenced blocks, HTML classes, links,
  headings, metadata fields, index providers, styles, and UI panels.
- Integrate the host with the Markdown preview pipeline and pass the current page
  path and appearance into render contributions.
- Render plugin failures as a visible inline callout that names the plugin and
  the error, while the rest of the page still renders.
- Reject duplicate plugin IDs and incompatible API versions with diagnostics,
  and keep contribution order deterministic.
- Add unit, preview, and GTK-free import coverage for the new contract.

## Capabilities

### New Capabilities

- `plugin-system`: The stable built-in plugin contract, registration and API
  compatibility rules, syntax-neutral contribution hooks, deterministic
  rendering order, failure isolation, and diagnostics.

### Modified Capabilities

None. The existing preview behavior is unchanged when no plugin claims a
construct.

## Impact

- `src/cartapacio/plugins/`: new GTK-free plugin API, host, and built-in registry.
- `src/cartapacio/preview/renderer.py`: optional plugin host, token and fence
  hooks, plugin styles, and plugin context.
- `src/cartapacio/preview/view.py`: create the preview with the built-in host and
  pass the current page path while rendering.
- `src/cartapacio/window.py`: provide the page path to the preview refresh.
- `tests/unit/test_plugin_kernel.py`: new kernel contract and failure tests.
- `tests/unit/test_preview_renderer.py` and `tests/ui/test_preview.py`: preview
  integration and no-plugin compatibility coverage.
- `tests/domain/test_import_boundary.py`: prove the kernel imports without GTK.
- Documentation: a developer-facing plugin kernel overview and the updated
  preview/security notes.
- No new runtime dependency, no JavaScript, and no network access.
