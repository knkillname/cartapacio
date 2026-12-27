---
mime: application/x-cartapacio-note
title: Collaborating
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - collaboration
---

# Collaborating

Contributions are welcome! To keep changes smooth and reviewable:

1. **Start with an issue or discussion** for bugs, ideas, and larger changes so the approach can be agreed on first.
2. **Use OpenSpec** for new features or behavior changes. Proposals live under `openspec/changes/` and include Mermaid UML diagrams showing SOLID/DRY/KISS design, spec deltas, and a task list ending with a refactoring task verified by the strict checks. Every task list also includes a final documentation update task before refactoring, described in the [OpenSpec Workflow](development/openspec-workflow.md).
3. **Keep UI changes consistent** with the GNOME Human Interface Guidelines and the existing Adwaita-inspired Vue/CSS token patterns, including keyboard access, focus order, labels, and light/dark and high-contrast support.
4. **Respect the architecture boundaries:** portable core logic belongs in `src/core/` with no Node, Electron, Vue, or DOM imports; privileged filesystem/process/security work belongs in `src/electron/`; UI and stores belong in `src/renderer/`. Keep source files at or below 1,000 lines and document modules with TSDoc overviews.
5. **Add tests** for UI-independent logic and run the full [verification suite](development/verification.md).
6. **Update the documentation notebook** under `docs/` when behavior, installation, note format, or developer workflows change, keeping front matter timestamps and relative links current.
7. **Write clear commits and pull requests** explaining what changed and why, with screenshots for visible UI changes when possible.

By participating, you agree to be respectful and constructive; harassment or exclusionary behavior is not tolerated.

## License

Cartapacio is free and open-source software released under the [MIT License](https://github.com/knkillname/cartapacio/blob/main/LICENSE).

Copyright © 2026 Cartapacio Contributors.

Back to the [Cartapacio Documentation](home.md).
