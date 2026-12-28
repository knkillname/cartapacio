---
mime: application/x-cartapacio-note
title: Tasks
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-28T20:49:08+00:00
tags:
  - documentation
  - user-guide
---

# Tasks

- Markdown task items use `- [ ]` for pending and `- [x]` or `- [X]` for done. Task-like lines in code blocks are ignored. Task-list parsing and Read-view checkboxes remain part of the Markdown baseline whether or not the Tasks Explorer plugin is enabled. In Read view, pending items show a `☒` cross and done items show a `☑` check using theme-appropriate contrast-checked colors—red and green under **Automatic**—so cross and check shapes distinguish states even without color or in high-contrast mode, while Edit view keeps the raw Markdown markers.
- The **Tasks Explorer** shell plugin is disabled by default; enable it in **Notebook Settings** to show the header bar **Tasks** toggle with pending tasks from every page and their source title. The content header remains reduced and contextual: it has no duplicate **Open Notebook** action (available in the Main Menu, `Ctrl+O`, and placeholders), **New Page** appears only while a notebook is open, and spacers separate navigation, creation, page, view, and mode groups without leaving orphan separators when groups are hidden.
- Enabling or disabling **Tasks Explorer** in **Notebook Settings** immediately shows or hides the header toggle; disabling it leaves the Tasks view if it is open, restoring the page or placeholder. Markdown task syntax still renders in Read view and remains editable in Edit view. The Tasks view hides the Contents panel transiently without changing the persisted `toc_open` visibility preference.
- Tasks in folders listed in `ignored_folders` are excluded from the Tasks view while their files remain on disk. Adding or removing an ignored folder in **Notebook Settings** refreshes the Tasks view immediately.
- Checking a task updates only the checkbox marker through the normal save path; activating a row opens the source page. Malformed or unreadable pages are skipped and reported with a toast.

## Example

- [x] Create a Markdown page in Cartapacio
- [ ] Check this example task in Read view or from the Tasks Explorer

The pending example also appears in the header bar **Tasks** view when **Tasks Explorer** is enabled, so you can complete it from there. With the default-disabled **Tasks Explorer** off, checkboxes continue to work in Read view but the header **Tasks** view is hidden.

See also: [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
