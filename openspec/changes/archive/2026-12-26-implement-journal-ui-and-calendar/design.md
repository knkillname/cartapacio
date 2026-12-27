# Design

## Context

Core journal path/creation logic and service IPC (`journal:open`, `journal:calendar`) already exist; OS-31 wires renderer actions/calendar UI and strengthens service/UI integration tests.

## Decisions

- `useJournalStore` owns `sidebarCalendarOpen`, displayed `year`/`month`, `entryDays`, loading and stale-response tokens. Toggling resets to the current local month and fetches `journal:calendar`. `openDate` flushes pending edits first, toasts when config diagnostics flag an invalid/ignored journal folder (service falls back to `Journal`), opens/creates via host IPC, applies returned snapshot, opens existing entries in Read and created entries in Edit through normal navigation/history, refreshes marks when the displayed month matches, and toasts failures leaving the current page untouched. Workspace switches and plugin disable reset the sidebar view; generation changes refresh marks.
- `MonthCalendar` is reusable and locale-aware (Intl month/weekday labels from active i18n locale), Monday-start via core `monthGrid`, previous/next month controls, day buttons with `YYYY-MM-DD, has entry/no entry` accessible labels, non-color `●` mark plus bold entry days, selected/pressed state, and arrow/Home/End focus navigation. `JournalDateDialog` uses ModalDialog with initial focus on selected day (`data-autofocus`), Cancel before suggested Open, Esc cancel, Return on calendar day triggering Open, month navigation resetting selection, and live entry marks. Sidebar `JournalCalendar` keeps calendar visible after opening an entry.
- App wires menu IDs, `Ctrl+J` gated by `journalActive`, sidebar toggle visible only when plugin active/notebook open, and calendar replaces the page tree without changing content view. MainMenu journal entries remain gated by the plugin prop.

## Diagram

```mermaid
classDiagram
    class JournalStore {
      +sidebarCalendarOpen
      +year
      +month
      +entryDays
      +toggleCalendar()
      +changeMonth()
      +openDate()
      +openToday()
    }
    class MonthCalendar
    class JournalCalendar
    class JournalDateDialog
    class JournalService {
      +openJournal()
      +journalCalendar()
    }
    JournalCalendar --> MonthCalendar
    JournalCalendar --> JournalStore
    JournalDateDialog --> MonthCalendar
    JournalDateDialog --> JournalStore : openDate
    JournalStore --> JournalService : journal:open/calendar
    App --> JournalCalendar
    App --> JournalDateDialog
```

Journal state transitions live in one store; calendar rendering is reusable between sidebar and dialog, and host owns path/config/creation rules (SRP/DRY/KISS).

## Risks

- Date dialog Return key can double-trigger day click and Open; dialog wrapper intercepts Enter on `[data-calendar-day]` with preventDefault and submits once; modal autofocus targets selected day via data-autofocus.
- Invalid journal folder fallback must still open default Journal notes; core parser diagnostics keep `journalFolder` null and service resolves `Journal`, while renderer shows a brief toast.
