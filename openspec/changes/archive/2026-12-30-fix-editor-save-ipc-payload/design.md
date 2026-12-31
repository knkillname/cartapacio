# Design

## Context

`useNotebookStore.call()` forwards payloads directly to the preload bridge. Vue `ref`/store values are reactive proxies, and Electron's contextBridge/ipcRenderer structured-copy rejects those proxies before IPC dispatch with `An object could not be cloned.` A page loaded from disk stores its `FileBaseline` in a ref, so `pages:save` fails in packaged Electron even though mock-bridge tests pass. The same risk exists anywhere a reactive payload is passed through `notebook.call()`, such as productivity undo capture data. The header Done action uses `.cp-button cp-button--suggested`; the generic `.cp-button:hover:not(:disabled)` rule has higher specificity than `.cp-button--suggested`, turning the accent background grey on hover.

## Goals / Non-Goals

**Goals:**
- Make every store IPC payload structured-clone-safe without changing channel contracts or host validation.
- Keep Ctrl+S, Done, close-window, and quit saves working with a loaded page baseline.
- Keep suggested and destructive hover surfaces semantically colored.
- Add regression tests that simulate Electron's structured clone boundary.

**Non-Goals:**
- No change to save conflict detection, recovery snapshot format, or IPC schemas.
- No change to close-handshake behavior when a genuine disk failure occurs.
- No general renderer state-management rewrite.

## Decisions

### Unwrap and clone payloads at the single store IPC boundary

Add `plainIpcPayload()` beside `hostBridge()` in `src/renderer/src/stores/host.ts`. It recursively unwraps Vue proxies with `toRaw`, copies arrays and plain object enumerable properties, and leaves primitives in place. `useNotebookStore.call()` applies it once before calling `bridge().request()`, so every store-mediated IPC call stays DRY and existing callers do not need to remember to spread `baseline` or other reactive values. This follows KISS and keeps the host contracts unchanged.

```mermaid
sequenceDiagram
  actor User
  participant Editor as EditView / App
  participant Store as notebook store
  participant Plain as plainIpcPayload()
  participant Bridge as preload contextBridge
  participant Host as Electron main IPC
  User->>Editor: Ctrl+S / Done / close window
  Editor->>Store: savePage()
  Store->>Plain: call('pages:save', { title, body, baseline })
  Plain->>Plain: toRaw + recursive plain copy
  Plain->>Bridge: structured-clone-safe payload
  Bridge->>Host: invoke('cartapacio:invoke', envelope)
  Host-->>Store: SavePageResult
  Store-->>Editor: saved / conflict / error
```

```mermaid
classDiagram
  class HostBridgeModule {
    +hostBridge() CartapacioBridge
    +plainIpcPayload(payload) T
  }
  class NotebookStore {
    +call(channel, payload, workspaceId) T
    +savePage(force?) boolean
    +flushPending() boolean
  }
  class CartapacioBridge {
    +request(channel, payload, workspaceId) T
  }
  NotebookStore --> HostBridgeModule : imports plainIpcPayload
  NotebookStore --> CartapacioBridge : request
  HostBridgeModule ..> CartapacioBridge : returns
```

### Keep semantic hover surfaces

Add variant-specific hover rules after the base variant definitions: `.cp-button--suggested:hover:not(:disabled)` mixes the accent color with the ink token, and `.cp-button--destructive:hover:not(:disabled)` mixes the danger color with the ink token. This preserves the neutral hover rule for ordinary buttons while keeping action hierarchy visible.

## Risks / Trade-offs

- [Cloning every IPC payload adds a small object traversal per call] → Payloads are short-lived DTOs and titles/bodies are primitive strings, so the copy is shallow over string references and negligible compared with IPC and disk I/O.
- [Non-JSON payload types could be altered by plain copying] → Store IPC payloads are JSON-like DTOs today; the helper copies arrays/plain objects and preserves primitives, and future binary channels should use an explicit channel contract rather than passing proxies.
- [Mock bridges can miss Electron serialization faults] → Regression tests call `structuredClone(payload)` inside bridge mocks before dispatching, mirroring Electron's boundary.
