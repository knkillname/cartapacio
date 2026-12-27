# Design

## Context

Linux users expect existing `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, `$XDG_STATE_HOME/cartapacio/state.conf`, recovery/trash roots, and new app-cache index location. Writes must be durable and never overwrite externally changed notes without an explicit baseline match. Node path strings cannot represent arbitrary non-UTF-8 bytes, so byte fidelity limitations are documented for unusual filenames.

## Decisions

- `NodeStorageAdapter` roots at an absolute directory; every `RelPath` resolves lexically inside root; mutations reject existing symlink components and targets; `stat`/`listDir` report symlink entries for core classification rather than following them.
- `writeAtomic`: compute/check expected baseline first; create missing parents (tracking created dirs); write hidden sibling temp with exclusive open; copy existing mode bits when overwriting; `fsync` file; rename temp to target; `fsync` parent directory; cleanup temp/created dirs on any error.
- `writeExclusive`: temp write + `linkSync(temp, target)` (fails if target exists) + unlink temp + fsync parent; never overwrites and never leaves partial target. `rename` rejects existing targets and symlinks; directory moves supported; `copyFile` uses exclusive write.
- SHA-256 via Node crypto; reads reject non-files/symlinks; bounded header reads decode lossily like reference header inspection, full reads require strict UTF-8.
- Platform roots: Linux resolves XDG config/state/data/cache env vars with `$HOME` fallbacks and `cartapacio` leaf; macOS/Windows use passed userData/cache roots (`<userData>/config|state|data`, `<cache>/cartapacio`), creating dirs lazily.
- Workspace write mutex is host orchestration (OS-18 consumer/OS-21) because adapter operations are synchronous/atomic individually.

## Diagram

```mermaid
classDiagram
    class StorageAdapter {
      <<interface>>
      +listDir()
      +stat()
      +readBytes()
      +writeAtomic()
      +writeExclusive()
      +rename()
      +removeTree()
      +hash()
      +baseline()
    }
    class NodeStorageAdapter {
      -root
      +capabilities
      -resolveRel()
      -assertNoSymlinks()
      -fsyncDirectory()
    }
    class PlatformRoots {
      +resolveAppRoots()
      +createRootAdapter(kind)
    }
    StorageAdapter <|.. NodeStorageAdapter
    PlatformRoots --> NodeStorageAdapter : creates
```

NodeStorageAdapter implements the shared core port and passes the common contract suite; platform root selection is a small pure mapping (LSP/DIP/SRP).

## Risks

- Directory fsync may fail on unusual filesystems; adapter reports errors rather than silently claiming durability.
- Non-UTF-8 Linux filenames are limited by Node string APIs; adapter uses URI-safe path validation and documents the limitation.
- Atomic rename replaces target after baseline check; workspace orchestration serializes writes to shrink TOCTOU windows.
