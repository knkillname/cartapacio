# Design

## Context

The 1.0.0 section previously included fixes for regressions introduced while building the new Electron/Vue/TypeScript release. A Keep a Changelog release entry must describe differences from the previous published release (`v0.3.0`), not the development history of the new implementation.

## Decisions

- Remove the entire `### Fixed` section from `1.0.0`; none of those items were user-facing defects in `v0.3.0`.
- Leave the user-facing `Added`, `Changed`, and `Removed` sections intact.
- Update the release notes from the corrected changelog so published notes match the repository.

```mermaid
flowchart LR
  Old[Dev-only Fixed entries removed] --> Changelog[User-facing 1.0.0 changelog]
  Changelog --> Metadata[Release metadata + docs checks]
  Metadata --> Main[Commit to main]
  Metadata --> Notes[Update v1.0.0 release notes]
```

KISS: a focused changelog correction with no application-code changes. DRY: release notes reuse the changelog section.

## Risks / Trade-offs

- [Existing tag points to the pre-correction changelog] → Update the tag to the corrected commit after the in-flight Release run completes and let the release workflow refresh notes, or edit release notes directly if the tag cannot be moved safely.
