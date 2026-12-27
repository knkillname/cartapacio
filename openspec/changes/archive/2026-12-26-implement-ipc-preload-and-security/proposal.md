# Proposal

## Why

The renderer must remain sandboxed and privileged host operations must cross one validated, correlated IPC boundary. Electron security also requires explicit navigation/window-open/permission denial, strict external scheme validation, and typed preload exposure.

## What Changes

- Add shared IPC request/response/event envelope types and channel allowlist in core/model.
- Implement the main-process IPC router with schema guards, requestId correlation, cancellation hooks, workspace authorization registry, and structured error responses.
- Implement Electron security configuration helpers (navigation/window-open/webview/permission denial) and apply them to the BrowserWindow; expose a narrow contextBridge API in preload with allowed channels, cancel, events, and lifecycle hooks.
- Add unit tests for router validation/authorization/cancellation/errors, workspace registry, and security URL/denial helpers.

No spec-level behavior changes.
