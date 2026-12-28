---
mime: application/x-cartapacio-note
title: Productivity
created: 2026-12-27T12:30:00+00:00
updated: 2026-12-28T20:49:08+00:00
tags:
  - documentation
  - user-guide
---

# Productivity

The **Productivity** plugin is a first-party notebook plugin enabled by default for capturing loose ideas, clarifying them into next actions, projects, waiting items, scheduled commitments, or someday items, and reviewing commitments. It stores everything in ordinary Markdown notes and can be disabled per notebook in **Notebook Settings**.

## Configure the plugin

1. **Productivity** is enabled by default. If it was disabled previously, enable it under **Plugins** in **Notebook Settings**; this writes or updates `[plugins] productivity = true` in the notebook's `cartapacio.toml` and does not create notes yet.
2. Open **Productivity** from the main menu or its shell entry point. The first setup proposes a complete layout in the active interface language.
3. Review or edit the suggested paths and save. The accepted paths are written explicitly under `[productivity]` in `cartapacio.toml`.

Suggested paths cover English, Spanish, French, German, Brazilian Portuguese, and Italian. They are suggestions only: changing the application language later translates labels and dates without renaming or moving notes. You can point the list notes to existing marker-valid notes or change any path later with **Layout Settings**.

```toml
[plugins]
productivity = true

[productivity]
inbox = "Productivity/Inbox.md"
actions = "Productivity/Actions.md"
waiting = "Productivity/Waiting.md"
someday = "Productivity/Someday.md"
projects_folder = "Projects"
```

Missing note files and folders are created on first write with normal Cartapacio front matter. Existing non-note files at a configured path are refused and never overwritten. Disabling the plugin hides its views and capture command immediately and leaves every note and configured path unchanged.

## Capture

The Productivity view shows an inline **Quick Capture** field above the current section, focused by default as soon as the view opens. Type an idea and press `Enter` or **Capture** to append one top-level bullet to the configured inbox; the field clears and keeps focus for the next idea. The same capture dialog is available from the Productivity menu or with `Ctrl+Shift+I` while the plugin is active. Capture never creates a checkbox or asks classification questions, `Shift+Enter` adds a line in the dialog, and a confirmation toast offers **Undo** while the appended item is unchanged. The header gear opens **Layout Settings**.

If the inbox is open in the editor, capture inserts into the active buffer so unsaved edits and autosave cannot overwrite each other. If it is closed, the host performs a baseline-checked atomic append. A conflict keeps the entered text available for retry. The first capture with no saved layout offers setup first and resumes with the retained text after setup is saved.

## Clarify the inbox

The **Inbox** section presents one item at a time and lets you edit it before deciding:

- **Not actionable:** discard with Undo, turn it into a normal reference note or append it to an existing note, or park it as a someday bullet.
- **Actionable:** save a next action with optional contexts, estimated minutes, and energy; schedule it for a date/time; record a waiting item with an optional follow-up date; create a project with an outcome and first action; or choose **Do Now** to keep the item visible until it is done or returned unchanged.

Cross-note changes write the destination first and remove the source only after success. Destination failures, source conflicts, and interruptions never lose the item; an interrupted move can leave a visible duplicate for resolution. Discarding removes the inbox item with Undo rather than deleting the note file.

## Projects, actions, and metadata

A project is a normal marker-valid note anywhere in the notebook with a `productivity` frontmatter mapping:

```yaml
productivity:
  outcome: "Publish version 1.0"
  status: active
```

Status is `active`, `someday`, or `done`. Active project notes and the actions note contribute their top-level unchecked tasks as next actions unless marked waiting or scheduled. Nested tasks, fenced code blocks, ignored folders, and tasks in inactive projects are excluded. Completing a project with open tasks asks for confirmation and never marks, moves, or deletes those tasks automatically.

Action annotations stay in the task line, are optional, and use locale-neutral tokens:

- `#ctx/phone` — one or more user-defined contexts
- `#time/15m` — estimated minutes
- `#energy/low`, `#energy/medium`, `#energy/high` — energy level
- `#waiting` and optional `#follow/YYYY-MM-DD` — waiting for someone or something
- `#scheduled/YYYY-MM-DD` or `#scheduled/YYYY-MM-DDTHH:mm` — day/time-specific commitment

Unknown tokens and surrounding Markdown remain untouched. Malformed or conflicting productivity metadata is reported in **Issues to review** rather than silently rewritten. Someday items are plain bullets in the someday note, so they never appear as pending checkboxes.

## Views and review

- **Next Actions** filters by context, time available, and energy. Actions missing a requested attribute stay reachable in the separate **Other actions** group instead of disappearing.
- **Projects** shows outcomes, status, next-action/waiting/scheduled counts, stalled projects with no next step, adding actions, and explicit status changes.
- **Waiting For** and **Scheduled** separate delegated reminders and day-specific commitments from next actions.
- **Someday** lets you promote an item to a next action or discard it.
- **Today** shows scheduled commitments due today or overdue, plus due waiting follow-ups. It never auto-schedules actions or creates follow-up tasks.
- **Review** guides a resumable pass over inbox, calendar, projects, waiting, someday, and loose-end capture. Progress and the last completion time are stored in app-local state, never in notes; there are no scores or streaks. Finishing without explicit edits leaves every notebook file byte-for-byte unchanged.

## Portable files and MCP

All productivity state is derived from visible notes on every refresh; there is no productivity database. The metadata namespace, statuses, and annotation tokens do not change with interface language.

When the plugin is active and configured for an authorized notebook, `cartapacio-mcp` exposes:

- `get_productivity_overview` — read inbox, next actions, projects, waiting, scheduled, someday, and diagnostics.
- `capture_productivity_item` — append one raw inbox bullet atomically.
- `review_productivity` — a prompt that asks an assistant to review the overview and propose classifications without silently modifying notes.

MCP exposes no classification mutation tool and never changes app-wide preferences. See [MCP Server](../development/mcp-server.md) for client setup and schemas.

## Related pages

- [Preferences, Capabilities, and Plugins](preferences-and-plugins.md)
- [Tasks](tasks.md)
- [Journal](journal.md)
- [Note Format](../note-format.md)
- [Home](../home.md)
