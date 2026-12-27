# Proposal

## Why

The Electron host must supply the platform ports used by core and IPC: cross-platform system appearance (nativeTheme baseline with optional Linux-only gsettings), trusted native folder dialogs, an allowlisting system opener that rejects unsafe/executable assets, a canonical-containment image asset protocol, and declared platform capability reporting.

## What Changes

- Implement appearance adapter (`nativeTheme` get/subscribe, themeSource polarity mapping, optional Linux gsettings text-scale/appearance watcher with no subprocess on other platforms).
- Implement dialog provider for trusted folder selection and opener adapter with http/https/mailto external allowlist and canonical regular non-symlink non-executable notebook asset checks.
- Implement hardened `cartapacio-asset://` protocol request resolver/handler (workspace id host, traversal/hidden/symlink/canonical containment checks, image-only types, safe headers) and privileged scheme registration glue.
- Implement platform capability reporting (Linux XDG preserved vs macOS paths, sandbox/opener/protocol/new capabilities); wire adapters and IPC routes into main.
- Add tests for appearance, dialogs, opener security, protocol traversal/symlink/mime, and capabilities.

No spec-level behavior changes.
