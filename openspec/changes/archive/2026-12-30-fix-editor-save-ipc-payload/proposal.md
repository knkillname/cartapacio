# Proposal

## Why

Saving a loaded page in the packaged Electron app sends the Vue reactive `baseline` object through the contextBridge, where structured cloning fails with `An object could not be cloned.` The editor shows the persistent save-failure banner, Done cannot leave Edit view, and closing the window is refused because the unsaved flush keeps failing. Suggested and destructive buttons also lose their semantic background color when hovered because the generic hover rule overrides their variant styles.

## What Changes

- Convert renderer IPC payloads into plain structured-clone-safe values before crossing the preload bridge, covering page saves, title commits, recovery, productivity undo, and other store calls.
- Keep the explicit-save, Done, Ctrl+S, close-window, and quit semantics working with a real Electron-style cloned payload.
- Preserve suggested accent and destructive danger button backgrounds on hover instead of letting the neutral button hover rule turn them grey.
- Add regression coverage that clones every mock IPC payload like Electron does and checks the suggested hover style contract.
- Update the changelog and verification notes, and record the work in the local masterplan.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: explicit save, Done, Ctrl+S, and close/quit must succeed for loaded pages through the real Electron IPC bridge; primary suggested/destructive action hover styling must keep its semantic surface.

## Impact

- Renderer: `src/renderer/src/stores/host.ts`, `src/renderer/src/stores/notebook.ts`, `src/renderer/src/styles.css`.
- Tests: `tests/component/editor-save.test.ts`, `tests/component/scenario-editor-note-flow.test.ts`, and a component style contract test.
- Docs: `CHANGELOG.md` and `docs/development/manual-ui-verification.md`.
- No change to notebook storage formats, IPC channel schemas, or the host save operation.
