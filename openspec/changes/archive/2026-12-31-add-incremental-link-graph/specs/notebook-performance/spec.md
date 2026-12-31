# Spec Delta

## ADDED Requirements

### Requirement: Indexed link rewrite candidates
Page and asset link rewrites MUST use maintained link adjacency to select candidate referencing notes when a current workspace index is available, while preserving byte-preserving rewrite semantics and skipping unrelated large notes.

#### Scenario: Graph selects referencing notes
- **WHEN** a page or asset is renamed or moved in an open workspace with a link index
- **THEN** only notes whose indexed destinations reference the old path are parsed and rewritten, yielding the same results as a full scan

#### Scenario: Unrelated notes are not read for candidate selection
- **WHEN** note adjacency shows no reference to the old path
- **THEN** rewrite candidate discovery does not scan or read unrelated notes
