# Proposal

## Why

The renderer needs a GNOME HIG / Adwaita-inspired design system and reusable accessible Vue primitives (shell layout, modal dialog focus trap, toasts, banners, menus, switches, text fields, access keys, shortcut map) before page workflows are built on top. Theme tokens and i18n catalogs must be imported directly from the shared core without IPC round-trips.

## What Changes

- Implement renderer CSS design tokens/layout/responsive rules for Adwaita-inspired shell: header bar, sidebar, content area, placeholders, high contrast/large-text support, focus rings, non-color cues.
- Implement Vue primitives: AppShell, ModalDialog (focus trap/restore, Esc, ARIA), ToastHost/live region, Banner, SwitchRow, TextField, Popover menu basics.
- Implement Pinia app store for toasts/modals/appearance/platform capabilities, shared-core theme application helper (CSS variables), direct i18n runtime import, and shortcut map helper.
- Add component/store tests (happy-dom) for modal behavior, toasts/banners, switches/fields, theme variables, and access-key/shortcut helpers.

No spec-level behavior changes.
