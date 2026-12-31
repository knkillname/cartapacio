---
mime: application/x-cartapacio-note
title: Resources
created: 2026-12-17T12:00:00+00:00
updated: 2026-12-30T21:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Resources

- A page `X` owns sibling directory `X/` as its resource bundle alongside its `X.md` content file. Every file under `X/` belongs to `X` as an asset unless it is a marker-valid `.md` subpage or lies inside that subpage's own bundle; asset folders without pages are transparent and stay owned by the enclosing page. A pending page directory owns its directory as its bundle until its `.md` file is created.
- Files outside any page bundle are unmanaged: they never appear in the Resource Explorer, page tree, or tasks, and Cartapacio leaves them untouched on disk. A `.md` file without the `mime: application/x-cartapacio-note` marker is a normal asset inside a bundle, not a subpage.
- Open the temporary **Resources** mode from the header control beside **Edit** while a page is open in Read or Resources view. It replaces the main content area with the Resource Explorer for the open page, and the control exposes its pressed state. Activating the control again, navigating to another page from the sidebar, history, link, or task, or choosing **Edit** leaves the explorer and returns to Read or Edit as appropriate; **Done** always returns to Read. The toggle is hidden in Edit view and Tasks view.
- While Resources mode is active, the Contents side panel and its header toggle are hidden transiently and `F9` has no effect; the stored `toc_open` visibility never changes and returns when you go back to Read.
- The explorer lists only the open page's owned assets in deterministic order, with readable bundle-relative paths, a thumbnail for supported PNG, JPEG, GIF, SVG, and WebP images, a symbolic icon for other assets, and grid and list presentations. Empty pages show a placeholder with guidance and an **Add…** action. The folder icon in the toolbar opens the current page's own resources directory with the OS file manager in folder notebooks, opening the real bundle directory; in `.zip` notebooks the button is disabled with an explanation and creates or extracts nothing. Missing or unsafe folder bundles show a brief toast and create nothing.
- **Add…** opens a multi-file chooser and copies selected files into the page bundle root, creating the bundle directory lazily and choosing collision-safe names by suffixing `-2`, `-3`, … before the extension without overwriting existing files. Canceling the chooser writes nothing. Adding an asset to a pending page materializes its marker-valid note file with the directory name as its title before or atomically with the copy.
- **Rename…** validates the new name, rejects hidden, escaping, absolute, slash-containing, and colliding names with complete localized inline feedback without raw path reasons and without overwriting, and moves the file within the bundle. Relative Markdown links and images that referenced the old asset path are rewritten to the new path. Validation, collision, or move failures leave the original asset in place and report the failure; filesystem move failures also show a toast using a localized template with the technical detail. If the move succeeds but a note reference cannot be rewritten, the asset remains at its new path, the failing note is left unchanged while other references are updated, and a toast reports the affected note.
- **Delete** snapshots the asset and, while the active notebook’s **Trash** plugin is enabled, persists its exact bytes and bundle-relative path under the notebook’s hidden `.cartapacio/trash/` directory before removing the file; if Trash persistence fails, the asset stays unchanged and an error toast appears. A successful delete shows a `Resource deleted` toast with **Undo**. Activating Undo before the toast closes restores the file at its original path with the exact original bytes and consumes the Trash entry; dismissing the toast or restarting leaves the same entry in that notebook’s **Trash** dialog, where **Restore** recreates it or reports a collision without overwriting an occupied path. With the **Trash** plugin disabled, Delete writes no `.cartapacio/trash/` entry and Undo uses only an in-memory snapshot until the toast closes. Permanently deleting or emptying Trash requires the HIG two-button confirmation and affects only the notebook’s hidden Trash copy. In `.zip` notebooks the same bundle layout and Trash rules live inside archive entries; archive images are served through the hardened custom protocol, and opening an archive resource with the system handler extracts validated bytes to a private temporary file (`0700` directory, `0600` file) cleaned on workspace close or application quit with a 24-hour stale sweep.
- In the Resource Explorer, single-clicking a resource selects it and moves focus without opening it; double-clicking a resource, or pressing Enter/Space on it, opens that regular file with the operating system default handler. Cartapacio does not reject resources by extension, launcher type, or executable bit; the OS decides according to user associations and permissions. Following a link to an existing asset in Read view also opens it with the OS handler without parsing, rendering, or rewriting it as a note. Missing, hidden, escaping, or symlinked targets are rejected, and a handler failure shows a brief toast while keeping the current page open.
- Read view renders relative CommonMark image destinations that resolve safely to existing supported image assets (PNG, JPEG, GIF, SVG, and WebP when available) within the content flow, fitted to the reading width, with alt text exposed as the accessible label and description. Remote images are never fetched, and missing, unsupported, escaping, symlinked, failed, or remote image destinations render readable fallback text without breaking surrounding content or offsets. Video, audio, PDF, raw HTML, and Office files are never rendered inline; the operating system handles them.
- Renaming, moving, or deleting a page keeps its complete bundle—assets and subpages—together, and renaming or moving a page rewrites relative asset destinations inside the moved bundle, including the page's own body. Ignored folders exclude their assets from managed resource listings and explorers while files stay untouched on disk.

## Example

This documentation page is itself `resources.md` inside the `user-guide/` folder. Its sibling bundle `user-guide/resources/` contains the example asset `example.svg`, so that file belongs to this page and appears in **Resources** mode while remaining unmanaged by other pages. The inline image below resolves to that bundle asset relative to this page and renders in Read view fitted to the reading width with its alt text exposed to assistive technologies:

![Cartapacio page bundle example diagram](resources/example.svg)

In Edit view the same image and an ordinary asset link look like this:

```markdown
![Cartapacio page bundle example diagram](resources/example.svg)

[Download the example SVG](resources/example.svg)
```

Open **Resources** from the header while viewing this page to see `example.svg` in the grid or list explorer, use **Add…**, **Rename…**, or **Delete** with **Undo**, use the folder icon to open the current resources directory with your OS file manager, or double-click (or press Enter/Space on) the asset to open it with your system image handler. Asset links such as `[Download the example SVG](resources/example.svg)` also open with the operating system default handler when activated in Read view.

See also: [Notebooks](notebooks.md), [Reading and Editing Pages](reading-and-editing.md), [Managing Pages](managing-pages.md), [Links](links.md), and [Note Format](../note-format.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
