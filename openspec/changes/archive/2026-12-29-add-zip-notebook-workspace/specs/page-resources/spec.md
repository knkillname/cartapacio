## MODIFIED Requirements

### Requirement: Custom asset protocol containment
Any custom Electron protocol used for notebook images or resources MUST resolve the active workspace once, reject hidden, absolute, traversal, double-encoded, NUL, and symlink path components, verify containment and regular-entry or regular-file status through workspace storage checks, restrict responses to supported raster/vector image types, and return safe errors without exposing absolute paths, archive internals, or allowing directory listing.

#### Scenario: Traversal and symlink protocol requests are rejected
- **WHEN** a renderer requests an asset URL containing `..`, encoded traversal, hidden components, or a path crossing a symlink in a folder notebook
- **THEN** the protocol handler rejects the request without reading the target and returns a safe error

#### Scenario: Archive traversal and reserved paths are rejected
- **WHEN** a renderer requests an archive asset URL containing traversal, encoded traversal, hidden `.cartapacio/`, or a missing entry
- **THEN** the protocol handler rejects the request without returning archive or reserved Trash bytes and returns a safe error

#### Scenario: Non-image protocol target is rejected
- **WHEN** a renderer requests a directory, note, archive, or arbitrary file through the image asset protocol
- **THEN** the handler returns a safe not-found/forbidden response and leaks no file content

## ADDED Requirements

### Requirement: Archive resource system-handler opening
Activating an archive resource MUST validate path containment, blocked extension, and executable mode, then open only validated bytes extracted to a private managed temporary file with cleanup; failure or rejection MUST show a brief toast and keep the page and archive unchanged.

#### Scenario: Archive resource opens from a managed temporary file
- **WHEN** the user activates a permitted resource in a `.zip` notebook
- **THEN** validated bytes are extracted with restricted permissions to a collision-safe private temporary file, the system handler opens it, and cleanup occurs on workspace close or application quit or through a 24-hour stale TTL sweep, leaving the archive unchanged

#### Scenario: Unsafe archive resource is rejected
- **WHEN** the user activates an archive resource whose path is hidden or escaping, whose extension or mode is blocked, or whose bytes cannot be validated
- **THEN** a brief toast error appears, no executable temporary file is written, and the archive remains unchanged

#### Scenario: Archive system handler failure shows feedback
- **WHEN** opening a permitted archive asset with the system handler fails
- **THEN** a brief toast error appears and the current page remains open
