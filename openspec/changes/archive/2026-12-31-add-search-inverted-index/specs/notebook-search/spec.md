# Spec Delta

## ADDED Requirements

### Requirement: Indexed tolerant search postings
Search MUST use a disposable per-workspace inverted index built from cached normalized page titles/bodies so queries do not reread and normalize every note body. Indexed search MUST preserve exact ranking tiers, prefix/substring behavior, bounded typo tolerance, snippets, exclusions, pending-page matches, cancellation, and incremental result batches; changed/renamed/deleted pages MUST update or invalidate postings.

#### Scenario: Query uses postings instead of disk bodies
- **WHEN** a user searches an open notebook with a warm valid search index
- **THEN** matching examines indexed postings/normalized metadata rather than reading every note body from disk and returns the same ranked results and snippets

#### Scenario: Exact and prefix matches are accelerated
- **WHEN** the query contains exact or prefix tokens present in many pages
- **THEN** results come from posting lists/token lookups without full-body scans and keep deterministic rank ordering

#### Scenario: Typo tolerance uses candidate vocabulary
- **WHEN** a query token has a one- or two-character typo
- **THEN** approximate matching is evaluated only over bounded candidate vocabulary/postings within the existing tolerance rules rather than every character of every body

#### Scenario: Index invalidation follows mutations and external changes
- **WHEN** a page is saved, renamed, moved, deleted, or changed externally
- **THEN** its postings are updated or invalidated before the next query and stale results are discarded safely

#### Scenario: Index stays outside notebooks and cancellable
- **WHEN** search builds, updates, or persists the index or the user types a superseding query
- **THEN** no cache/index file is written inside a notebook and superseded generation work is cancelled
