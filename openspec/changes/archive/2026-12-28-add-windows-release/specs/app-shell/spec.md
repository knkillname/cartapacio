# Spec Delta

## MODIFIED Requirements

### Requirement: Cross-platform host adapters and no loopback server
The host MUST communicate with the renderer through Electron IPC and MUST NOT run a local HTTP loopback server. Platform-specific behavior MUST be isolated behind core ports so Ubuntu Linux, macOS Electron, Windows Electron, and future browser/Android adapters share the isomorphic core without platform imports in core modules.

#### Scenario: Desktop communication uses IPC
- **WHEN** the renderer requests notebook data or mutations in the desktop application
- **THEN** it uses Electron IPC and validated custom protocol resources, not an HTTP or WebSocket loopback server

#### Scenario: Platform behavior is isolated
- **WHEN** core modules are compiled for another host or tested in isolation
- **THEN** they import no `node:*`, Electron, Vue, or DOM APIs, and OS-specific behavior such as Linux `gsettings` or Windows filesystem/timing differences is provided by an optional adapter
