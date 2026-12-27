# Design

## Context

Closing the primary window or quitting must flush pending page edits through the IPC handshake and keep the window open with a banner if flushing fails. Startup/second-instance path handling must reject invalid paths without changing the current notebook. Window geometry persists size and maximized state, not position.

## Decisions

- Pure coordinator classes receive callbacks/state stores so ordering and failure behavior are testable without Electron: `CloseCoordinator` allow/reject state machine; `OpenPathQueue` pending path forwarding; `WindowStateTracker` debounced persistence with 1024×680 defaults and 320..16384 bounds; `parseOpenPathArg` validates one optional existing non-hidden non-symlink directory.
- Main uses `app.requestSingleInstanceLock()`; failed lock quits; `second-instance` forwards parsed path; `activate` recreates window only if none.
- Window close event calls `preventDefault`, sends `lifecycle:before-close` to renderer, waits for `lifecycle:resolve-close` (or timeout policy) and only destroys/saves when allowed; failed flush cancels close. `before-quit` uses same guard to cover Ctrl+Q.
- BrowserWindow uses native frame, default 1024×680 minimum 1024×600 usability, sandbox/contextIsolation/no nodeIntegration, and preload `out/preload/index.cjs`.

## Diagram

```mermaid
classDiagram
    class LifecycleController {
      +parseOpenPathArg()
      +secondInstance()
      +closeRequested()
      +resolveClose()
    }
    class CloseCoordinator {
      +requestClose()
      +resolve(allowed)
      +isClosing()
    }
    class WindowStateTracker {
      +restore()
      +update(bounds, maximized)
      +flush()
    }
    LifecycleController --> CloseCoordinator
    LifecycleController --> WindowStateTracker
```

Lifecycle logic is isolated from Electron APIs for deterministic tests, while the thin entrypoint wires BrowserWindow/IPC adapters (DIP/SRP/KISS).

## Risks

- Renderer crash/unresponsive during close handshake: add bounded wait/fallback in host; failed saves keep window open.
- Window state mapping to existing XDG `state.conf` is completed when Node storage lands in OS-18; OS-16 uses an injected state store.
