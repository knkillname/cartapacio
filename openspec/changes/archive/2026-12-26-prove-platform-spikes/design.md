# Design

## Context

The plan keeps one TypeScript codebase with an isomorphic core and platform adapters. Some platform guarantees (POSIX atomic rename/fsync/mode, recursive watchers, SAF/File System Access limits) cannot be assumed across Linux, macOS, browser, and future Android.

## Decisions

- **Storage/atomic writes:** Node adapter owns atomic temp+rename, mode preservation, fsync, SHA-256 baseline/conflict checks, and canonical containment; browser/Android declare missing capabilities via `StorageCapabilities`.
- **Jobs:** Electron uses utilityProcess for long-lived index/search/scan work with worker_threads fallback; browser uses Web Workers; requestId + cancellation + batch deltas avoid serialization storms. Workers are trusted compute, never a plugin sandbox.
- **Lifecycle/security:** contextIsolation + sandbox + typed preload + CSP + fuses; no local HTTP loopback; external scheme allowlist and validated asset protocol; Linux sandbox handled with AppArmor/setuid packaging in release work.
- **Parsing/editor:** strict micromark/mdast core with selective extensions, CodeMirror decorations, Web Worker parsing, block memoization, lazy sanitized MathJax/Mermaid; span-preserving TOML editing with golden tests; YAML Document API tested against fixtures.
- **Portability:** browser/Android adapters are future degraded modes, never claimed to provide POSIX parity. Linux XDG paths/formats preserved.

## Diagram

```mermaid
classDiagram
    class PortDecision {
      +port: StorageAdapter|FileWatcher|ThemeProvider|Opener|DialogProvider|JobRunner
      +linuxAdapter
      +macosAdapter
      +browserCapabilityFlags
      +androidCapabilityFlags
    }
    class AdrRecord {
      +title
      +decision
      +risk
      +fallback
    }
    PortDecision --> AdrRecord : documented by
```

Each port decision records its platform guarantees, fallback, and unresolved risk so implementation changes can test against explicit capabilities (SOLID/DRY/KISS).

## Risks

- Sandbox policy on Ubuntu 26.04 may require packaging-specific AppArmor or setuid helper steps; tracked for release packaging change.
- Browser/Android cannot guarantee atomic/mode/fsync/watcher parity; capability flags must gate UI and tests.
