# Design

## Context

Electron `nativeTheme` is the cross-platform appearance baseline; only Linux may optionally read GNOME text-scaling/accent via `gsettings`, and macOS/Android must never spawn that subprocess. External URLs allow only http/https/mailto; asset opening and protocol serving validate canonical containment and reject symlinks/executables. The asset protocol is Electron `protocol.handle`, never a loopback HTTP server.

## Decisions

- `ElectronThemeProvider` accepts `nativeTheme`-like object and platform; on Linux reads `text-scaling-factor` via injected/execFileSync gsettings with timeout/fallbacks, never on darwin/win32. `themeSourceForColorTheme` maps automatic→system, named light/dark→light/dark. Subscribe to nativeTheme `updated` and optionally a Linux `gsettings monitor` child with cleanup.
- `ElectronDialogProvider` wraps `dialog.showOpenDialog` for open/new folder selection, registers returned root via callback and returns WorkspaceId. Tests inject fake dialog callbacks.
- `ElectronOpener`: `openExternal` validates with `validateExternalUrl`; `openNotebookAsset` resolves workspace root via registry, validates rel path, walks lstat components rejecting symlinks, realpaths and verifies containment, requires regular file, denies dangerous extensions and executable permission bits, then calls shell.openPath and rejects on non-empty error string.
- Asset protocol resolver takes URL `cartapacio-asset://<workspaceId>/<relPath>`; decodes path once, rejects percent-encoded traversal/double encodings/hidden/NUL/backslash, walks lstat/canonical containment, restricts to PNG/JPEG/GIF/SVG/WebP, returns bytes/status/content-type/nosniff/CSP for SVG. Handler returns `Response`.
- Platform capabilities report declared storage/security/theme/opener/protocol guarantees; Linux preserves XDG paths.

## Diagram

```mermaid
classDiagram
    class ThemeProvider {
      <<interface>>
    }
    class Opener {
      <<interface>>
    }
    class DialogProvider {
      <<interface>>
    }
    class ElectronThemeProvider
    class ElectronOpener
    class ElectronDialogProvider
    class AssetProtocolResolver
    class PlatformCapabilities
    ThemeProvider <|.. ElectronThemeProvider
    Opener <|.. ElectronOpener
    DialogProvider <|.. ElectronDialogProvider
    Opener --> AssetProtocolResolver : shared containment rules
    ElectronOpener --> PlatformCapabilities
```

Host adapters implement narrow core ports, share containment/URL security helpers, and remain testable without a display (LSP/DIP/SRP).

## Risks

- Linux gsettings may be missing or malformed: fallback to defaults (textScale 1) without failing startup; kill monitor on unsubscribe.
- SVG can execute scripts if navigated directly: serve images only through protocol with `nosniff` and CSP sandbox header; no remote refs fetched.
