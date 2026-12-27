# Proposal

## Why

Large notebooks and hostile inputs must not freeze the app, leak stale job results, fetch network resources, or bypass containment/security boundaries. The stress fixture, cancellation path, index serialization, network guard, and audit evidence need hardening and a recorded baseline.

## What Changes

- Stream search batches incrementally per scanned page with cancellation checks around async page reads, compact index snapshot JSON serialization, and verify warm index reuse/crash isolation/stale-generation rejection.
- Expand the deterministic ≥1,000 marker-page stress fixture with nested folders/bundles/assets/ignored folders/pending tasks, log timing/heap baseline, verify sidebar flattening/task/search exclusions/cancel early stop/stale rejection; add superseded streaming search cancellation and latest-generation job tests.
- Add session-level Electron `webRequest` network denial (cancel http/https/ws/wss except trusted dev renderer origin) while retaining strict CSP, IPC payload/workspace validation, hardened asset protocol/opener checks, and safe math/Mermaid rendering; add CSP/network-deny security tests and performance/security verification docs baseline.

No spec-level behavior changes (hardening against adapted performance/security requirements).
