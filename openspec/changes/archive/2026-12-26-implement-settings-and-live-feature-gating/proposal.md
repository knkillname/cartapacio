# Proposal

## Why

Users need Preferences to choose the alphabetical Color Theme and toggle global shell plugins, and Notebook Settings to edit journal folder, page template, ignored folders, capability overrides, and notebook-scoped plugin overrides with format-preserving host writes, immediate live application, validation feedback, and safe failure rollback.

## What Changes

- Add Settings Pinia store loading/saving app preferences, applying color theme immediately, refreshing notebook snapshots after global plugin changes, opening dialogs, calling config:update with snapshot application, and reporting failures without altering previous state.
- Add PreferencesDialog (alphabetical Color Theme select with localized labels, global plugin SwitchRows with descriptions/unavailable reasons, immediate save, failure rollback, Esc/Close) and NotebookSettingsDialog (journal folder/page template inputs with in-notebook chooser lists, Clear actions, ignored folder add/remove with candidates and error handling, generated capability and notebook-scoped plugin override SwitchRows with effective state/override status/Use Global Default reset, unavailable reason rows, compact action-row buttons, failure rollback, Esc/Close).
- Wire Main Menu Preferences/Notebook Settings actions and overlays, initialize stored theme/preferences at startup, close active page on snapshot changes when its page becomes ignored (live rescan cleanup), keep registry descriptions aligned with catalogs, update POTFILES/styles, and add component tests covering theme ordering/application, global plugin gating, settings flows, resets, live disabling, ignored-page cleanup, and save failures.

No spec-level behavior changes (implements notebook-configuration and shell-plugins UI requirements).
