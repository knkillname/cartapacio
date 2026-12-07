# Design

## Context

See `proposal.md`. Change 13 defines page namespaces: page `w` owns `w/` and
page `Projects/Notes` owns `Projects/Notes/`. The scanner already reports those
directories as page assets. The editor owns a `GtkSource.Buffer`, and the
preview renders GFM with a CSP that already allows `file:` images relative to a
page base URI.

## Goals / Non-Goals

- **Goals:** copy into the page namespace, deterministic collision handling,
  link insertion, drag-and-drop plus a keyboard path, large-copy progress,
  image preview, non-image opening, toast.
- **Non-Goals:** attachment rename/delete, remote URLs, clipboard image paste,
  and in-app attachment browsing.

## Decisions

### 1. Repository owns destination selection and atomic copy

`attachment_destination(slug, filename)` rejects empty names, path separators,
hidden names, and Markdown files. It inspects the existing namespace entries and
appends `-2`, `-3`, … before the suffix until the name is free, comparing
case-insensitively so a case-only duplicate is handled deterministically.

`add_attachment(slug, source, filename=None)` creates the namespace directory
lazily, copies into a hidden temporary file in that directory, fsyncs, and
`os.replace`s it onto the destination. A failed copy leaves no partial
attachment. The repository remains GTK-free.

### 2. AddAttachment service computes the Markdown target

`AddAttachment.execute(slug, source)` copies the file and returns an
`Attachment` with the resulting vault path, the target relative to the page
file's directory, and whether the suffix is an image. The relative target is
computed with pure POSIX paths, so a root page `Home` links `Home/pic.png` and
`Projects/Notes` links `Notes/pic.png`.

### 3. Editor inserts links at the cursor

`EditorView.insert_markdown_link(label, target, image=...)` wraps the current
selection as the label when one exists, otherwise uses the file name. It inserts
`![alt](target)` for images and `[label](target)` for other files, adds newlines
only when needed, and leaves the cursor after the link.

### 4. Dialog and drag-and-drop

`win.add-attachment` opens a `Gtk.FileDialog`. The editor and the preview stack
receive a `Gtk.DropTarget` for `Gdk.FileList`; a drop adds each file in order.
The menu action is the keyboard alternative and is reachable from the page menu
and context menu.

### 5. Large-copy progress

Copies at or above a 5 MiB threshold use asynchronous Gio copying to a hidden
temporary file while a thin `Gtk.ProgressBar` below the content header reports
progress. Small copies stay synchronous. Completion finalizes the temporary
file, inserts the link, and hides the bar.

### 6. Preview behavior

Image links render through the existing Markdown renderer and the page base URI;
the CSP already permits `file:` images. `_on_preview_internal` opens a resolved
non-page file with `Gio.AppInfo.launch_default_for_uri`; missing paths still
report "Page not found". Page links keep navigating.

## Risks / Trade-offs

- **Case-insensitive collision check on a case-sensitive filesystem** → Matches
  the scanner's collision policy and avoids confusing names.
- **Asynchronous large copies** → Tests must pump the main loop; small copies
  remain simple.
- **Drop targets on WebKit** → WebKit may consume some drops; the dialog and
  menu action remain the guaranteed path.
- **No undo yet** → Change 36 can add undo; the attachment toast is stable.

## Migration Plan

No data migration. Additive repository methods, service, and UI.
