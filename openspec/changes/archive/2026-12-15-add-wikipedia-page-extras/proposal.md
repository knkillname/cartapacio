# Proposal

## Why

Cartapacio notes already contain relative links, tags, timestamps, headings, and a folder hierarchy, but the Read view does not surface how a page connects to the rest of the notebook. Wikipedia-style page information — backlinks, related links, shared-tag neighbors, and page facts — helps readers navigate without cluttering Markdown files or adding proprietary metadata. The capability framework's declarative page-extra contract lets this arrive as an opt-in Read-view component.

## What Changes

- Add the `wikipedia-page-extras` capability, disabled by default, with a generated Preferences row labeled `Page Information` and a description explaining the Read-view information panel.
- When enabled, add a collapsible `Page Information` panel to Read view containing:
  - `What Links Here`: distinct other notebook pages with valid internal Markdown links resolving to the open page, sorted by display title, each opening that page through normal navigation.
  - `See Also`: distinct internal page targets linked from the open page in first-appearance order, each opening that target through normal navigation.
  - `Related Pages`: distinct other pages sharing at least one tag with the open page, ordered by shared tag count descending and then display title, each opening that page.
  - `Page Facts`: read-only display of the page's display title, notebook-relative path, tags, managed created/updated timestamps, heading count, and word count.
- Ignore external links, broken or escaping relative links, and malformed or unreadable notes when computing backlinks and related pages; never modify any note file.
- Refresh the panel when the open page, notebook contents, links, or tags change; omit the panel in Edit view and when the capability is disabled.
- Show concise accessible empty-state text for empty link or related-page sections and make every listed page keyboard- and pointer-activatable with clear accessible names.
- Keep all derived information in memory from the current notebook snapshot without persistent indexes or new front matter fields, and document the capability in `README.md`.

## Capabilities

### New Capabilities

- `wikipedia-page-extras`: Toggleable Read-view page information panel covering backlinks, outgoing internal links, tag-related pages, page facts, refresh, resilience, and accessibility.

### Modified Capabilities

None. The capability framework change defines the page-extra contract and Read-view baseline; this capability owns the derived page information behavior.

## Impact

- Adds UI-independent page-extra computation under `src/capabilities/wikipedia.rs` or an adjacent core module with unit tests for link resolution, backlinks, tag relationships, sorting, malformed-note skipping, and page facts.
- Adds app-side rendering of the collapsible Read-view page information panel and navigation hooks in `src/app.rs` and a new UI helper module as needed, reusing existing note loading, link classification, page display-title, and navigation flows.
- Adds no third-party dependencies and no persistent notebook index; relies on existing notebook scanning, `note`, `links`, `markdown`, and `notebook` helpers.
- Adds no on-disk format changes, front matter changes, or migration; defaults leave existing pages unchanged.

## Design Principles

### SOLID: page-extras computation is UI-independent

```mermaid
flowchart TD
    Capability[capabilities::wikipedia] --> Backlinks[Compute what links here]
    Capability --> Links[Compute see also]
    Capability --> Related[Compute related pages]
    Capability --> Facts[Compute page facts]
    Backlinks --> Extras[Structured PageExtra sections]
    Links --> Extras
    Related --> Extras
    Facts --> Extras
    Extras --> Panel[Generic GTK page-extra panel]
    Panel --> Navigation[Existing page open flow]
```

The capability computes structured sections from notebook data without GTK types. The UI renders section entries generically and invokes the existing navigation flow when an entry is activated.

### DRY: reuse existing note, link, and title rules

```mermaid
flowchart LR
    Notes[Notebook Markdown files] --> Loader[Existing note loader]
    Loader --> Parser[Existing Markdown link extraction]
    Parser --> Resolver[Existing resolve_link]
    Resolver --> Backlinks[Backlinks and see-also lists]
    Loader --> Metadata[Existing tags and title metadata]
    Metadata --> Related[Related Pages by tags]
    Metadata --> Facts[Page Facts]
```

Link classification, path containment, implicit directory pages, display titles, tag parsing, and timestamp decoding use the existing core functions rather than duplicating Markdown or notebook rules.

### KISS: derive on demand with no notebook index

```mermaid
flowchart TB
    Open[Open page in Read view] --> Snapshot[Read current notebook files]
    Snapshot --> Compute[Build sections for that page]
    Compute --> Panel[Render collapsible panel]
    Panel -->|Activate page| Open
```

The panel is computed from the current notebook snapshot when needed, with no persistent index, background watcher, or on-disk metadata. Malformed or unreadable files are skipped so one bad note cannot break the panel.
