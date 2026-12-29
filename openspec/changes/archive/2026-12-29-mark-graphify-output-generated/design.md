# Design

## Context

`graphify-out/` is local, ignored generated output. GitHub language statistics are cached asynchronously; the API still reports the old HTML byte count after removal. Adding a Linguist generated-file rule protects against recurrence and may invalidate the language cache.

## Decisions

- Add `graphify-out/** linguist-generated=true` to `.gitattributes`.
- Keep the existing `graphify-out/` ignore entry; the attribute is a safeguard, not a replacement.

```mermaid
flowchart LR
  Graphify[Graphify generated output] --> Ignore[.gitignore blocks tracking]
  Graphify -.->|if ever tracked| Attr[.gitattributes linguist-generated]
  Attr --> Stats[Excluded from GitHub language statistics]
```

KISS: one metadata line. DRY: repository ignore and Linguist attribute both point at the same generated path.

## Risks / Trade-offs

- [GitHub statistics refresh asynchronously] → Verify the tracked tree/API and allow GitHub time to recompute; the attribute provides a persistent safeguard.
