---
mime: application/x-cartapacio-note
title: Links
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T12:00:00+00:00
tags:
  - documentation
  - user-guide
---

# Links

- Standard inline Markdown links such as `[Other](other.md)` open relative marker-valid `.md` pages in Read view; relative paths must stay inside the notebook. A relative link to a pending page directory or a missing `.md` page opens an in-memory Edit draft titled from the link label or destination stem without creating a file; saving the modified draft writes the target `.md` with managed front matter and the `mime` marker, while leaving an unedited draft writes nothing.
- Existing non-note files—including `.md` files without the Cartapacio marker and other assets such as `X/report.pdf`—open with the operating system default handler and are never parsed, edited, or rewritten as notes. Launcher failure shows a brief toast and keeps the current page open. `http`, `https`, and `mailto` links open with the system default handler.
- Read view styles available links with the normal link color and single underline, and marks broken links distinctly with a contrast-checked broken-link semantic color plus a non-color error/wavy underline cue, including in high-contrast mode where colors flatten to the system foreground. Pending `.md` destinations, missing `.md` links, missing assets, escaping paths, ignored targets, and symlinked targets are broken; tooltips and accessible descriptions identify the state. Pending and missing `.md` links remain activatable to open drafts, while missing assets, escaping paths, and ignored targets show a toast error without creating or opening files.
- Internal navigation records history with **Back** and **Forward** (`Alt+←` / `Alt+→`), following renamed/moved page paths.
- Renaming or moving a page rewrites relative `.md` destinations for that page and its subpages and rewrites relative link and image destinations to assets inside the moved page bundle—including the renamed or moved page's own body—while preserving unrelated bytes. Renaming a resource rewrites relative links and images that pointed to the old asset path.

The pages in this documentation notebook link to each other with relative `.md` paths; you can follow those links in Read view to navigate the documentation.

See also: [Managing Pages](managing-pages.md), [Resources](resources.md), and [Page Information](page-information.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
