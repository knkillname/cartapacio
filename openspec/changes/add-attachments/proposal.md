# Proposal

## Why

The Add Attachment action is a placeholder. Readers need to place images and
other files beside a page, link them from the Markdown, preview images, and open
non-image files with the desktop default application. Copying must stay inside
the vault and must never overwrite an existing attachment.

## What Changes

- Add repository primitives that choose a collision-safe attachment name inside
  a page's namespace and copy the file atomically, creating the namespace when
  missing.
- Add an `AddAttachment` service that validates the source, copies it, and
  reports the vault path, relative Markdown target, and image-ness.
- Add an "Add Attachment…" file dialog to the page menu action.
- Insert the matching Markdown link at the editor cursor, or append it, and
  open the page in Edit mode.
- Accept file drops on the editor and preview as an alternative to the dialog.
- Show a progress bar for large copies after a size threshold.
- Render image links in the preview and open non-page internal file links with
  the default application.
- Show an "Attachment Added" toast.

## Capabilities

### New Capabilities

- `attachments`: attachment copying, collision-safe names, link insertion,
  drag-and-drop, progress, preview images, and default-application opening.

### Modified Capabilities

- `vault-repository`: add attachment destination and copy primitives.
- `page-editor`: add Markdown link insertion at the cursor.

## Impact

- New `cartapacio.application.attachments` service.
- `FileSystemPageRepository` and the repository port gain attachment methods.
- `EditorView` gains Markdown link insertion.
- `CartapacioWindow` gains the attachment action, dialog callback, drop targets,
  progress bar, and link routing changes.
- New integration and UI tests.
