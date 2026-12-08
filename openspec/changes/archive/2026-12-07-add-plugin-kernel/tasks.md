# Tasks

## 1. Plugin API and host

- [x] 1.1 Add `cartapacio.plugins.api` with the API version, manifest, context,
  contribution value objects, and contribution protocols; verify imports succeed
  in a plain Python process.
- [x] 1.2 Add `cartapacio.plugins.host` with deterministic registration,
  duplicate-ID rejection, API compatibility checks, diagnostics, and safe
  contribution dispatch; verify `tests/unit/test_plugin_kernel.py` covers each
  rule.
- [x] 1.3 Add the static `cartapacio.plugins.builtin` registry and an empty
  built-in host; verify the registry returns no plugins and no diagnostics.
- [x] 1.4 Verify plugin failure isolation and escaped inline error callouts for
  fenced renderers and decorators in the kernel unit tests.

## 2. Preview pipeline integration

- [x] 2.1 Add the optional plugin host to `PreviewRenderer`, apply fenced-block
  and token hooks, pass page context, and append plugin styles; verify the new
  preview tests render a claimed fence and decorate links and headings.
- [x] 2.2 Verify an unknown fenced info string still renders as a code block and
  an empty host produces the same document as before the kernel.
- [x] 2.3 Verify plugin CSS appears only when a plugin contributes styles and
  that the base content security policy is unchanged.

## 3. Preview view and window integration

- [x] 3.1 Create `PreviewView` with the built-in host and pass the current page
  path from both the initial page render and the preview refresh; verify the UI
  preview test observes plugin context for the selected page.
- [x] 3.2 Expose the active plugin host from the preview view for future
  diagnostics; verify the UI test can read it without enabling JavaScript.

## 4. Verification and documentation

- [x] 4.1 Extend `tests/domain/test_import_boundary.py` to import every plugin
  module in a fresh process and verify `gi` is not loaded.
- [x] 4.2 Add a developer documentation page describing the plugin kernel,
  contribution kinds, ordering, diagnostics, and the no-new-syntax rule; verify
  `hatch run docs` builds without warnings.
- [x] 4.3 Run `hatch check`, `hatch test --cover`, and
  `openspec validate add-plugin-kernel --strict`; fix every failure.

## Workflow follow-up

- Sync the `plugin-system` delta into the main specs and archive the change.
- Add the kernel's developer-facing change to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark the kernel done and point at
  `add-vault-settings`.
