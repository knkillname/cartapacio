# Design

## Context

Core must compile in Node, Web Worker/browser, and Electron utility processes without platform imports. All notebook paths are validated relative POSIX-style paths; adapters map them to OS paths/handles and enforce containment.

## Decisions

- Brand `RelPath` and `WorkspaceId`; expose `asRelPath` only for adapter boundaries after validation. Reject empty, absolute, backslash, NUL, `.`, `..`, hidden segments.
- Keep error unions structured and JSON-serializable so IPC and localization map them without raw English fragments.
- Ports are narrow single-purpose interfaces (`StorageAdapter`, `FileWatcher`, `ThemeProvider`, `Opener`, `DialogProvider`, `JobRunner`, `PlatformHost`).
- Adapter conformance is one reusable Vitest contract suite parameterized by an adapter factory and capability expectations.

## Diagram

```mermaid
classDiagram
    class CoreModel {
      +RelPath
      +WorkspaceId
      +FileStat
      +FileBaseline
      +StorageCapabilities
    }
    class StorageAdapter {
      <<interface>>
      +listDir()
      +stat()
      +readBytes()
      +writeAtomic()
      +writeExclusive()
      +rename()
      +remove()
    }
    class FileWatcher {
      <<interface>>
      +watch()
    }
    class JobRunner {
      <<interface>>
      +run(request)
      +cancel(requestId)
    }
    class Application {
      +useCases()
    }
    Application --> StorageAdapter
    Application --> FileWatcher
    Application --> JobRunner
    StorageAdapter --> CoreModel
```

The core depends only on abstractions, letting Electron, browser, and Capacitor adapters share one contract suite (DIP/SRP/KISS).

## Risks

- Exact optional property typing can complicate DTO construction; builders/tests will catch mismatches at compile time.
- Branded paths require deliberate adapter casts; all validation is centralized in path helpers.
