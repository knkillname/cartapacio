# Proposal

## Why

The `tables` capability must render gated semantic Markdown tables with local horizontal fallback, and the default-enabled `toc` capability must expose a collapsible, persisted Contents side panel with heading navigation, F9 shortcut, capability/page/view gating, and adaptive overlay behavior.

## What Changes

- Add TOC Pinia store deriving non-empty headings from active Read body with the active table feature, computing available/panel visibility, loading/persisting `toc_open` through new `app:get-toc-open`/`app:set-toc-open` IPC handlers using shared app state, and navigating/focusing headings by ordinal.
- Annotate ReadView heading ordinals for duplicate-safe anchors and focus targets; wrap rendered tables in an accessible horizontal-scroll container with semantic header/body cells and inline content; add Contents panel styles/adaptive overlay behavior.
- Wire header Table of Contents toggle (F9 tooltip, pressed state, Read-only availability), F9 shortcut, AppShell contents slot with TocPanel, capability toggling/live refresh, and transient hiding in Edit/Resources/Tasks/no-heading/disabled states; add component tests for tables gating, TOC entries/duplicates/navigation/F9/persistence/transient hiding.

No spec-level behavior changes (implements page-toc and tables capability requirements).
