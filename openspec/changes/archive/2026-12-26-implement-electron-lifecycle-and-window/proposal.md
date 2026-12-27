# Proposal

## Why

The Electron host must own single-instance activation, startup/second-instance folder-path forwarding, main window creation, window-state restoration/persistence (size and maximized only), and the before-quit/window-close guard that flushes pending renderer edits before closing.

## What Changes

- Implement testable lifecycle helpers: CLI/desktop folder argument parsing/validation, second-instance open queue, close guard coordinator, window-state tracking with debounce/size bounds/defaults, and state persistence hooks.
- Implement the Electron main entrypoint that requests a single-instance lock, creates the sandboxed BrowserWindow with restored state, forwards second-instance paths to the renderer, intercepts close/before-quit to request renderer flush, and saves window state.
- Add lifecycle unit tests and build verification.

No spec-level behavior changes.
