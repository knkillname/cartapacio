# Proposal

## Why

The journal plugin must expose Today’s Journal (`Ctrl+J`), a Journal for Date dialog with keyboard-accessible calendar, and a sidebar calendar view with entry marks, configured-folder support, safe open-or-create rules, and plugin-gated live disable restore.

## What Changes

- Add Journal Pinia store managing sidebar calendar view/month/entry marks, Today/date open-or-create via `journal:open` with pending-edit flush, snapshot application, Read vs Edit opening rules, calendar refresh, workspace/plugin reset, and failure toast/state preservation.
- Add reusable locale-aware Monday-start MonthCalendar (prev/next month, entry marks with non-color/accessibility labels, keyboard focus navigation), sidebar JournalCalendar view, and JournalDateDialog (initial calendar focus, Cancel before Open, Esc cancel, Return/Open action).
- Wire Main Menu Today’s Journal/Journal for Date actions, `Ctrl+J`, sidebar header calendar toggle, live plugin disable restoring page tree, invalid journal-folder toast, POTFILES updates, and store/component/service tests including configured/ignored folder behavior.

No spec-level behavior changes (implements journal requirements).
