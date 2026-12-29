# app-shell Specification

## Purpose

Provides the minimal executable shell of Cartapacio as an Electron desktop application with an Adwaita-inspired Vue interface using Ubuntu 26.04 system runtime libraries.

## Requirements

### Requirement: Native GNOME main window
The application MUST start as an Electron desktop application with a native window frame and an in-app GNOME HIG / Adwaita-inspired Vue interface, showing a main window with a header bar hosting the notebook interface, exiting cleanly when the window is closed.

#### Scenario: Main window startup
- **WHEN** the application binary runs in a compatible graphical session
- **THEN** a resizable Electron window appears containing a header bar and the notebook interface styled with Adwaita-inspired design tokens

#### Scenario: Clean shutdown
- **WHEN** the user closes the main window
- **THEN** the application flushes pending edits and state and exits with status code 0

### Requirement: Application identity and icons
The application MUST bundle the `io.github.cartapacio.Cartapacio` application icon and required symbolic UI icons as local SVG assets, and MUST display the bundled application name, version, and icon in the About dialog and use the bundled icon as the default window icon without depending on a system icon theme.

#### Scenario: About dialog shows application icon
- **WHEN** the user opens the About dialog
- **THEN** the dialog shows the Cartapacio application name, version, and bundled application icon

#### Scenario: Incomplete system icon theme
- **WHEN** the active desktop icon theme is unavailable or lacks icons required by the interface
- **THEN** the application renders its bundled SVG icons instead of missing-icon placeholders

### Requirement: Linking against Ubuntu 26.04 system libraries
The application MUST ship as an Electron application whose runtime dependencies resolve from Ubuntu 26.04 system libraries and bundled Electron resources without requiring a development toolchain at runtime.

#### Scenario: Running without additional dependencies
- **WHEN** the packaged application runs on an Ubuntu 26.04 desktop with GNOME
- **THEN** the application starts using its bundled Electron runtime and declared system runtime packages without installing extra development packages

#### Scenario: Verifiable dynamic linking
- **WHEN** the packaged Electron binary's dynamic dependencies are inspected with `ldd` and Debian dependency tooling
- **THEN** required system libraries resolve from package-managed system paths rather than unmanaged copies outside the declared package dependencies

### Requirement: Strict static analysis and formatting
The TypeScript project MUST include versioned strict lint, formatting, typecheck, and test configuration so that formatting, ESLint across all sources including core/renderer import boundaries, `vue-tsc` strict checking, tests, and the production build complete without errors or warnings in the development environment.

#### Scenario: Strict quality checks pass
- **WHEN** `scripts/verify/verify.sh` runs inside the development environment
- **THEN** formatting, lint, typecheck, tests, build, documentation validation, OpenSpec validation, and catalog validation exit with status code 0

#### Scenario: Strict lint settings are part of the repository
- **WHEN** the repository is inspected
- **THEN** the ESLint, Prettier, TypeScript, and Vitest configuration files are versioned alongside the package manifest

### Requirement: Source file line limit
Every TypeScript, Vue, and CSS source file in the repository MUST contain no more than 1000 lines, and the test/verification suite MUST fail with a report naming each offending file and its line count when the limit is exceeded.

#### Scenario: Source files stay within the line limit
- **WHEN** `npm run check:limits` runs during verification
- **THEN** it checks every repository source file outside generated, dependency, docs, and local scratch directories and exits with status code 0 when every file has at most 1000 lines

#### Scenario: Oversized source file is rejected
- **WHEN** a source file contains more than 1000 lines
- **THEN** the limit check exits with a non-zero status and reports the offending file path and line count

### Requirement: Desktop folder-path launch
The desktop entry template MUST accept a folder path argument and declare folder MIME association for explicit "Open With" launches, and the installer MUST preserve that argument placeholder when rewriting the installed executable path.

#### Scenario: Desktop entry carries a folder placeholder
- **WHEN** the desktop template is generated for packaging or installation
- **THEN** its `Exec` uses the executable followed by `%f` and its `MimeType` includes `inode/directory`

#### Scenario: Installed desktop entry keeps the placeholder
- **WHEN** `install/install-linux.sh` rewrites `Exec` to the installed binary's absolute path
- **THEN** the resulting `Exec` line ends with `%f` and passes the selected folder path to Cartapacio

#### Scenario: Desktop launch opens the selected folder
- **WHEN** a launcher passes an existing notebook folder path through the desktop file
- **THEN** Cartapacio opens that folder as the active notebook using the same path-handling flow as the command line

### Requirement: Electron security boundary
The Electron host MUST run the renderer with context isolation, sandboxing, no Node integration, a narrow typed contextBridge preload API, strict Content Security Policy, navigation/window-open denial, permission denial by default, and hardened Electron fuses; all privileged filesystem and OS operations MUST go through validated IPC commands.

#### Scenario: Renderer cannot access privileged APIs directly
- **WHEN** renderer code attempts to access Node.js built-ins, `require`, or Electron modules
- **THEN** those APIs are unavailable and privileged actions are possible only through the typed preload bridge

#### Scenario: Renderer cannot navigate or open remote windows
- **WHEN** note content or script attempts navigation, window opening, or remote requests
- **THEN** the host denies navigation/window creation and Content Security Policy blocks network connections

#### Scenario: IPC validates callers and payloads
- **WHEN** the renderer sends an IPC command with an invalid payload, unauthorized workspace identifier, or escaping path
- **THEN** the host rejects the command without reading or modifying files outside the authorized workspace root

### Requirement: Cross-platform host adapters and no loopback server
The host MUST communicate with the renderer through Electron IPC and MUST NOT run a local HTTP loopback server. Platform-specific behavior MUST be isolated behind core ports so Ubuntu Linux, macOS Electron, Windows Electron, and future browser/Android adapters share the isomorphic core without platform imports in core modules.

#### Scenario: Desktop communication uses IPC
- **WHEN** the renderer requests notebook data or mutations in the desktop application
- **THEN** it uses Electron IPC and validated custom protocol resources, not an HTTP or WebSocket loopback server

#### Scenario: Platform behavior is isolated
- **WHEN** core modules are compiled for another host or tested in isolation
- **THEN** they import no `node:*`, Electron, Vue, or DOM APIs, and OS-specific behavior such as Linux `gsettings` or Windows filesystem/timing differences is provided by an optional adapter
