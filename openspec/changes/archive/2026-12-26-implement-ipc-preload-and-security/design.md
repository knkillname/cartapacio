# Design

## Context

Renderer has no Node/Electron access. Main issues opaque workspace IDs only after trusted folder selection/CLI validation; renderer passes workspace-relative paths and request envelopes. Every privileged command validates payload shape and workspace authorization. Security defaults deny navigation, new windows, webviews, permissions, and non-allowlisted URL schemes.

## Decisions

- Unified invoke channel `cartapacio:invoke` carries `{requestId, channel, workspaceId?, payload}`; responses are `{requestId, ok:true, value}` or `{requestId, ok:false, error:{code,message,path?,detail?}}`. Events use `cartapacio:event` `{type, requestId?, workspaceId?, data}`.
- `IpcRouter` registers per-channel `{validate, handler, cancel?}`; validates payload before handler, authorizes workspace for channels requiring it, catches errors into structured codes, tracks active requestIds, ignores duplicate/unknown cancels, and returns correlation ids unchanged.
- `WorkspaceRegistry` maps branded random UUID workspace IDs to canonical root paths and storage instances; unknown/unauthorized IDs reject with `unauthorized` without filesystem access.
- Preload exposes `window.cartapacio.request(channel, payload?, workspaceId?)`, `cancel(requestId)`, `onEvent(listener)`, and lifecycle hooks; preload rejects channels outside the shared allowlist before sending.
- `security.ts` validates external URLs to http/https/mailto without control/whitespace tricks, denies navigation/window-open/webview/permissions on a window/session, and exposes helpers testable with fakes.

## Diagram

```mermaid
classDiagram
    class IpcRouter {
      +register(channel, spec)
      +handle(request, context)
      +cancel(requestId)
      +emit(type, data)
    }
    class WorkspaceRegistry {
      +issue(root, storage)
      +get(id)
      +remove(id)
    }
    class PreloadBridge {
      +request()
      +cancel()
      +onEvent()
      +lifecycleHooks()
    }
    class SecurityPolicy {
      +validateExternalUrl()
      +lockdownWindow()
      +lockdownSession()
    }
    PreloadBridge --> IpcRouter : contextBridge invoke
    IpcRouter --> WorkspaceRegistry : authorize
    IpcRouter --> SecurityPolicy : structured errors
```

Request validation, authorization, and cancellation live in one router; preload is merely a typed allowlisted transport; security policy is independent of command handlers (SRP/DIP/KISS).

## Risks

- Generic request method relies on shared channel allowlist and main-side validation; handlers must never trust renderer payloads.
- Cancellation hooks must be wired by job handlers in OS-20; router exposes registration and invokes hooks safely.
