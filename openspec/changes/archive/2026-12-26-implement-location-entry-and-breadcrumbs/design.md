# Design

## Context

Core `location` module already implements target collection, accent/case-tolerant normalization, ranking, and input resolution; AppShell owns header/content layout; snapshot activePlugins resolves global plugin preferences. OS-38 wires stores/components/shortcuts and a dedicated breadcrumbs bar.

## Decisions

- `useLocationStore` flattens snapshot PageDtos into `LocationTarget`s, computes text/z-index dropdown suggestions via core `suggestLocations` limit 10 while active, starts with selected index -1 (matching reference session), arrow keys clamp/resolve like reference, `confirm` prefers an explicitly selected suggestion then resolves raw input via `resolveLocationInput`, toasts localized `Couldn’t open page` on unresolved input, and opens targets via `openContentPath` with pending drafts in Edit so normal flush/history/sidebar selection apply; entry closes only after successful open and cancels on workspace/snapshot loss. `LocationEntry` autofocuses/selects prefilled current path, prevents Escape propagation to shell sidebar collapse, and exposes combobox/listbox option labels `Title — path`.
- Header title is a flat button labeled `Enter Location` with tooltip `Enter Location (Ctrl+L)` when a notebook is open; clicking opens entry, Ctrl+L triggers store.open (focuses if already active), no notebook renders plain title and ignores shortcut/none. AppShell adds `breadcrumbsOpen` prop and dedicated slot region beneath header; layout switched to flex column so hidden/added bars never leave orphan space or misplace workspace.
- `BreadcrumbsBar` finds ancestor chain in snapshot page tree for activeBasePath; ancestor buttons call existing `openBasePath` (flush/pending Edit drafts/history), current item is span with aria-current; bar visible only when global `breadcrumbs` snapshot activePlugin + active page + Read (not Edit) or Resources view; hidden in Edit/Tasks/Search/disabled without affecting header title/location entry. Preferences global plugin toggle refreshes notebook snapshot and updates bar immediately app-wide.

## Diagram

```mermaid
classDiagram
    class LocationStore {
      +active
      +query
      +suggestions
      +open()
      +cancel()
      +moveSelection()
      +confirm()
      +openTarget()
    }
    class LocationEntry
    class BreadcrumbsBar
    class AppShell
    class App
    LocationEntry --> LocationStore
    App --> LocationEntry
    App --> BreadcrumbsBar
    App --> AppShell : breadcrumbsOpen prop/slot
    LocationStore --> NotebookStore : openContentPath()
```

Location session state lives in one store, breadcrumb trail derivation is pure from snapshot tree, and header/layout independence is preserved via separate slots (SRP/DRY/KISS).

## Risks

- Ctrl+L/Escape focus and propagation in header could conflict with shell Escape collapsing sidebar; LocationEntry stops Escape propagation and tests assert header/page unchanged on cancel.
- Breadcrumb ancestor pending pages must open Edit drafts without creating files and hide bar in Edit; tests assert pending open path, openInEdit true, no create calls, and bar visibility rules across Edit/Tasks/Resources/disabled.
