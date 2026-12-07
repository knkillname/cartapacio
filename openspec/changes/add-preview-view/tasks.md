# Tasks

## 1. Renderer

- [x] 1.1 Add `PreviewRenderer` with `markdown-it-py` GFM mode; verify tables, strikethrough, code, and links.
- [x] 1.2 Add a task-list rule; verify unchecked and checked disabled checkboxes.
- [x] 1.3 Add the strict CSP, Adwaita-aligned CSS, and dark/high-contrast classes; verify the sandbox and appearance output.

## 2. Preview widget

- [x] 2.1 Add `PreviewView` with JavaScript disabled and link policy handling; verify the settings and URI classification.
- [x] 2.2 Load each page with its directory as the base URI; verify relative and root-style links.

## 3. Window integration

- [x] 3.1 Replace the page placeholder with the preview and make it the default page state; verify a selected page renders content.
- [x] 3.2 Route internal links through navigation, external links to the default handler, and broken links to a toast; verify each path.
- [x] 3.3 Follow Adwaita dark mode and high contrast; verify the appearance classes.

## 4. Verification

- [x] 4.1 Add `tests/unit/test_preview_renderer.py` and `tests/ui/test_preview.py`; verify rendering, sandbox, links, toast, and appearance.
- [x] 4.2 Update the GTK-free import boundary test and verify the renderer imports without `gi`.
- [x] 4.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.4 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
