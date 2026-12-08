# ✅ Cartapacio 0.1.0 release checklist

:::{admonition} ⚡ TL;DR
This checklist records the HIG, accessibility, adaptive, feedback, packaging,
and performance evidence used to sign off the Cartapacio 0.1.0 native package.
Every item is checked or explicitly waived.
:::

- **Release:** 0.1.0
- **Date:** 2026-12-07
- **Signer:** Mario Abarca <knkillname@gmail.com>
- **Package:** `dist/cartapacio_0.1.0_all.deb`
- **SHA256:** `d5cc3df7e0b87f903ee2a99bd0fa1404a0a074226623183dd6a21641ed0457c4`
- **Size:** 75,804 bytes

## 🎨 HIG gate

- [x] Standard GTK 4 / libadwaita widgets and style classes; no custom CSS
  beyond the approved standard classes — `tests/unit/test_strings.py`,
  `tests/ui/test_menus.py`.
- [x] No hard-coded fonts, colours, or absolute GTK sizes — 
  `test_no_hard_coded_fonts_in_gtk_widgets`, `test_only_standard_css_classes`.
- [x] Icon-only controls have a tooltip and an accessible label — 
  `test_icon_controls_have_accessible_text` plus code audit of
  `Gtk.AccessibleProperty.LABEL` wiring.
- [x] Every core action has a keyboard path — `test_core_accelerators`,
  `test_controls_are_focusable`, `test_context_menu_and_section_activation_work_from_the_keyboard`.
- [x] Header capitalization and sentence-case descriptions — writing audit in
  `tests/unit/test_strings.py` and the menu/dialog tests.
- [x] Ellipses appear only on actions that require further input — 
  `test_menu_actions_that_need_input_use_ellipsis`.
- [x] Light, dark, and high-contrast preview modes — `tests/ui/test_theme.py`,
  `tests/ui/test_preview.py`.
- [x] Layout works at 360×294 and 1024×600; content is clamped to a readable
  width — `tests/ui/test_adaptive.py`.
- [x] Persistent state uses a banner, transient events use a toast, decisions
  use a dialog, and empty states use an `Adw.StatusPage` — feedback audit and
  the UI test suite.
- [x] Dialogs use Cancel first, a specific affirmative verb, initial focus, and
  Escape to cancel — `test_new_page_dialog.py`, `test_rename_page_dialog.py`,
  `test_move_page_dialog.py`, `test_delete_dialog.py`,
  `test_section_dialogs.py`.
- [x] Destructive actions have confirmation or real undo, with one destructive
  style per view — `tests/ui/test_delete_dialog.py`,
  `tests/ui/test_operation_undo.py`.
- [x] Domain and application layers do not import `gi` — 
  `tests/domain/test_import_boundary.py`.

## ♿ Accessibility

- [x] Keyboard-only operation — `tests/ui/test_keyboard.py`.
- [x] Accessible names for icon-only controls — code audit and
  `test_icon_controls_have_accessible_text`.
- [x] High-contrast theme support — `tests/ui/test_theme.py`,
  `tests/ui/test_preview.py`.
- [x] Large-text behaviour follows Adwaita typography; no fixed font sizes —
  `test_no_hard_coded_fonts_in_gtk_widgets`.
- [x] **Waived:** manual screen-reader pass — no screen reader is available in
  this environment; accessible labels, focusability, and roles are covered by
  the automated keyboard tests.
- [x] **Waived:** on-screen keyboard (OSK) pass — no OSK session is available;
  every core action has a keyboard accelerator and focusable control.

## 📐 Adaptive layout

- [x] 360×294 narrow layout collapses the sidebar and keeps actions reachable —
  `test_narrow_layout_collapses_the_sidebar`,
  `test_narrow_header_keeps_actions_reachable`.
- [x] 1024×600 and large desktop sizes resize without errors —
  `test_resizing_does_not_raise`.
- [x] Content uses `Adw.Clamp` with a readable maximum width — 
  `test_content_is_clamped`.
- [x] **Waived:** compositor-driven tiling — tiling is controlled by the
  window manager; the app uses a standard `Adw.NavigationSplitView` and the
  resize sequence completes without errors.

## 💬 Feedback, dialogs, and menus

- [x] Banner for persistent state, toast for transient events, dialog for
  decisions, placeholder for empty states — feedback audit across the UI suite.
- [x] Dialog order, verbs, focus, Escape, and no unexpected dialogs — dialog UI
  tests listed above.
- [x] Primary, page, and context menus place actions in the expected groups and
  use header capitalization — `tests/ui/test_menus.py`.
- [x] Writing audit: familiar terms, no “vault” or “slug”, correct ellipses — 
  `tests/unit/test_strings.py`.
- [x] Icon audit: symbolic UI icons, application icon, contrast — 
  `tests/unit/test_strings.py`, `tests/unit/test_metadata.py`,
  `tests/ui/test_about_identity.py`, and package contents.

## 📦 Package and verification

- [x] `hatch check` passes with 0 errors.
- [x] `hatch test --cover` passes: 640 passed, 4 performance tests deselected,
  90% coverage.
- [x] `hatch run ci` passes: 640 passed, 4 deselected.
- [x] Audit subset passes: 47 tests.
- [x] `hatch run perf` passes: scan 1.248 s, search rebuild 0.033 s, query
  0.001 s, preview 0.2 ms, bulk rewrite 3.313 s.
- [x] `hatch run package` builds `cartapacio_0.1.0_all.deb`.
- [x] `cartapacio --version` reports `cartapacio 0.1.0` from the extracted
  package.
- [x] `desktop-file-validate` passes.
- [x] `appstreamcli validate --no-net` passes.
- [x] `glib-compile-schemas --strict data` passes.
- [x] `openspec validate --specs` passes: 34 specs.
- [x] Package contents include the command, Python package, desktop entry,
  AppStream metadata, hicolor icons, GSettings schema, changelog, and copyright.

## 🔒 Security model and known limitations

- [x] Preview security documented: JavaScript disabled, CSP `default-src
  'none'`, remote resources blocked, local file/data images only, raw HTML
  rendered without script execution.
- [x] Newer-schema pages are readable but read-only.
- [x] Known limitations documented: no sync or multi-user support, no
  encryption, no Flatpak packaging, no translations in 0.1.0, session-scoped
  undo, and the WebKitGTK preview is the only renderer.

## ✍️ Sign-off

- [x] Release notes updated: `docs/developer/release-notes-0.1.0.md`.
- [x] Checklist has no open items and every waiver has a reason.
- [x] Signed off by Mario Abarca on 2026-12-07.
