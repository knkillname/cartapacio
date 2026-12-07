# Proposal

## Why

Page identity is currently implicit in strings. Later scanners, link resolution,
rename/move transactions, and the sidebar need one canonical definition of a
page name, slug, and vault-relative path so invalid names, path escapes, Unicode
variants, and case collisions cannot silently corrupt the vault. Change 05
provided the fixtures; this change defines the value objects those fixtures will
exercise.

## What Changes

- Add `cartapacio.domain.slug` with three immutable value objects:
  - `PageName`: a leaf page name.
  - `Slug`: a vault-relative page path without the `.md` extension.
  - `VaultPath`: a safe filesystem path relative to the vault root.
- Validate page names as non-empty NFC strings containing only Unicode letters,
  digits, and underscore. Leading digits, Unicode names, and Python keywords are
  valid; spaces, hyphens, dots, slashes, and empty names are rejected.
- Reject non-NFC input with a clear error. Callers are responsible for
  normalizing user input before constructing a value object.
- Give `Slug` leaf, parent, and child helpers, root/relative path conversion, and
  a case-folded collision key.
- Allow `VaultPath` to represent the vault root, reject absolute paths and `..`
  escapes, and provide parent/child helpers and a collision key.
- Add domain tests for valid and invalid names, Unicode, relationships,
  collisions, and path safety, plus a check that the domain package does not
  import `gi`.
- **Out of scope:** filesystem reads or writes, page header parsing, link
  scanning/resolution, UI, and a user-input normalization helper.

## Capabilities

### New Capabilities

- `page-identity`: canonical page names, slugs, vault-relative paths, their
  relationships, and collision keys.

### Modified Capabilities

None.

## Impact

- `src/cartapacio/domain/`: new package and slug/path value objects.
- `tests/domain/`: new value-object and import-boundary tests.
- No runtime dependencies, public UI, or existing spec changes.
