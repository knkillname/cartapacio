# Design

## Context

Core search and notebook scan/tasks jobs already support requestId/cancellation, and main IPC/asset/opener security helpers exist. OS-40 hardens streaming/cancellation/serialization, broadens stress/security verification, and records a baseline.

## Decisions

- `searchBatches` no longer preloads `loadSearchDocuments`; it iterates flattened scanned pages, reads one document at a time, checks `shouldCancel` before and after each async read, and emits sorted batches incrementally so long scans stream early and cancellations stop traversal. `serializeIndexSnapshot` emits compact JSON reducing cache snapshot size/time while preserving schema parse compatibility.
- Stress fixture seeds 1,000 marker pages (900 root + 100 nested under pending folders), bundle assets, ignored Archive pages/tasks, and pending/done tasks; verifies note count/ignored exclusion/task counts/flatten expectations/search result order, logs scan/task/flatten/search timings and heap delta, verifies cancellation via `shouldCancel` early traversal stop and stale JobRegistry rejection. Jobs tests add superseded search generation cancellation with early batch stop and latest-only 300 result completion.
- `security.ts` adds `installNetworkDeny(session, allowedAppUrl)` using `webRequest.onBeforeRequest` filter `http/https/ws/wss`; production file app cancels all, trusted http(s) dev origin may pass only same origin. Called from `lockdownWindow` alongside navigation/window-open/webview/permission denial; CSP (`default-src 'self'`, `script-src 'self'`, `connect-src 'none'`, asset img-src, no object/base/form) remains locked. Tests inspect CSP meta directives and fake webRequest listener behavior. Docs record performance baseline and security checklist in verification/platform-spikes pages.

## Diagram

```mermaid
classDiagram
    class SearchBatches {
      +streamPerPage()
      +checkCancel()
    }
    class StressFixture {
      +1000Pages()
      +nestedBundles()
      +ignoredFolders()
      +tasks()
    }
    class SecurityGuard {
      +lockdownWindow()
      +installNetworkDeny()
      +CSP()
    }
    SearchBatches --> StressFixture : timing/cancel
    SecurityGuard --> StressFixture : audit tests
```

Streaming search and security guard changes are isolated in core/security modules with pure test fixtures and deterministic evidence (SRP/DRY/KISS).

## Risks

- Incremental search must preserve exact batch ordering/final emissions and cancellation semantics; existing search/jobs tests plus new superseded-generation test guard behavior.
- Network denial must not block the Vite dev server in development; allowed origin is derived only from the trusted app URL passed to lockdown, while production file URLs deny all network patterns.
