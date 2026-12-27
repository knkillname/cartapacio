# Spec Delta

## MODIFIED Requirements

### Requirement: Open resources with the system handler
Activating a resource in the Resource Explorer MUST open the file with the operating system default handler without parsing, rendering, or rewriting it as a note, after validating canonical containment and rejecting symlinks and executable/launcher assets. Failure to launch the system handler or rejection of an unsafe target MUST show a brief toast and keep the current page and resources unchanged.

#### Scenario: Explorer activation opens the system handler
- **WHEN** the user activates an asset entry in the Resource Explorer
- **THEN** the operating system default handler opens that file

#### Scenario: System handler failure shows feedback
- **WHEN** opening an asset with the system handler fails
- **THEN** a brief toast error appears and the current page remains open

### Requirement: Render supported image assets in Read view
Read view MUST render relative CommonMark image destinations that resolve safely to existing supported image assets inside the notebook (PNG, JPEG, GIF, SVG, and WebP when available) within the content flow, fitted to the reading width, with alt text exposed as accessible label and description and without network fetches. Electron MUST serve validated images through a canonical-containment-checked custom protocol or local blob URLs, never a generic `file://` exposure.

#### Scenario: Relative image asset renders in Read view
- **WHEN** a page contains `![Diagram](X/diagram.png)` and the image asset exists inside the notebook
- **THEN** Read view displays the image in the rendered document fitted to the reading column

#### Scenario: Alt text is accessible
- **WHEN** a rendered image has alt text `Diagram`
- **THEN** the image exposes `Diagram` as its accessible label and description

#### Scenario: Remote image is not fetched
- **WHEN** a page contains `![Remote](https://example.com/image.png)`
- **THEN** Read view does not perform a network request and shows fallback content instead of a remote image

## ADDED Requirements

### Requirement: Custom asset protocol containment
Any custom Electron protocol used for notebook images or resources MUST resolve the active workspace root once, reject hidden, absolute, traversal, double-encoded, NUL, and symlink path components, verify canonical containment and regular-file status with filesystem checks, restrict responses to supported raster/vector image types, and return safe errors without exposing absolute paths or allowing directory listing.

#### Scenario: Traversal and symlink protocol requests are rejected
- **WHEN** a renderer requests an asset URL containing `..`, encoded traversal, hidden components, or a path crossing a symlink
- **THEN** the protocol handler rejects the request without reading the target and returns a safe error

#### Scenario: Non-image protocol target is rejected
- **WHEN** a renderer requests a directory, note, archive, or arbitrary file through the image asset protocol
- **THEN** the handler returns a safe not-found/forbidden response and leaks no file content
