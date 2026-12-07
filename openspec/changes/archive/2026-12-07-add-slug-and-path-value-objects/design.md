# Design

## Context

See `proposal.md` — Why. The repository has no domain package yet; `tests/domain`
exists but contains no tests. Change 05 added fixture vaults, and Changes 07–13
will consume page identity. The application code currently imports GTK, so the
new package must stay independent of `gi` and standard-library only.

The specs define observable rules for page names, slugs, vault paths, their
relationships, collision keys, and the dependency boundary. This design chooses
the representation and error behavior behind those rules.

## Goals / Non-Goals

**Goals:**

- A small, immutable domain API that later parsers, scanners, and services can
  depend on.
- One canonical validation path for page-name segments.
- Safe vault-relative paths that cannot escape the vault root.
- Tests that run without a display or GTK.

**Non-Goals:**

- Filesystem reads, writes, moves, or `pathlib.Path` resolution against a real
  vault.
- Page header parsing, Markdown parsing, link resolution, or UI.
- A user-facing normalization or validation message layer.
- Persisting or migrating existing names.

## Decisions

### One module in a new domain package

Create `src/cartapacio/domain/__init__.py` and
`src/cartapacio/domain/slug.py`. The package name follows the masterplan's
domain layer, and the module keeps the three small value objects together
because they share validation and conversion rules. Splitting into
`page_name.py`, `slug.py`, and `vault_path.py` was considered but adds imports
and navigation without a real boundary yet. Later domain concepts get their own
modules.

The package `__init__.py` stays a docstring-only package marker; callers import
classes from `cartapacio.domain.slug` directly.

### Frozen, slotted value objects

Use `@dataclasses.dataclass(frozen=True, slots=True)` for all three types. This
gives value equality, hashing, immutability, and low overhead. Plain classes
with manual `__eq__` were rejected as unnecessary, and mutable objects were
rejected because identity values must not change after validation.

Each type exposes `__str__` returning its canonical text. `PageName` and `Slug`
also support ordering where it is useful for deterministic sorting; `VaultPath`
does not need ordering.

### Reject non-NFC input

Reject a page name when `unicodedata.is_normalized("NFC", text)` is false. The
error tells the caller to normalize input first. Normalizing silently inside the
value object was rejected because it would make two different input strings map
to one filesystem path without the caller seeing the change, which is dangerous
during rename and collision handling. The UI can normalize before constructing
the object when it is implemented.

### Validate characters explicitly

A page-name character is valid when it is `_` or `str.isalnum()` returns true.
A regular expression such as `\w` was considered, but `str.isalnum()` states the
intended rule directly and avoids regex differences around Unicode marks. The
empty string, any whitespace, `/`, `\\`, `-`, and `.` therefore fail. Leading
digits and Python keywords pass because they are ordinary alphanumeric text.

Validation raises `ValueError` with a message naming the invalid value. A custom
exception hierarchy was rejected for this small change; callers can catch
`ValueError` and later map it to a field error.

### Slugs compose page names

`Slug` stores the canonical vault-relative text without `.md`. Construction
splits on `/`, rejects empty segments and `.`/`..`, rejects a trailing `.md`,
and validates every segment as a `PageName`. This guarantees that a slug cannot
contain a segment that a page name would reject.

`Slug` provides:

- `leaf` and `display_name` returning the final `PageName`.
- `parent` returning the parent `Slug`, or `None` at the top level.
- `child(name)` returning a new `Slug`.
- `from_page_path(path)` requiring a `.md` suffix and stripping it.
- `collision_key` returning the case-folded canonical text.

### Vault paths are safe, not page-named

`VaultPath` wraps a `pathlib.PurePosixPath` and represents a path relative to
the vault root. It accepts the root as `.` and provides `root()`. It rejects
absolute paths, empty input, and any `..` segment. Unlike `Slug`, it does not
apply page-name rules to every segment because attachments may contain spaces,
dots, hyphens, and other legal filename characters.

`VaultPath` provides `is_root`, `parent`, `child(name)`, `as_posix()`,
`collision_key`, and `from_slug(slug)` for the page file path. Parent of the
root returns `None`. The type is pure: it never touches the filesystem or
resolves symlinks. The adapter layer will combine it with a real vault root and
perform the final containment check.

### Case-folded collision keys

Every value exposes `collision_key` as `text.casefold()`. `casefold()` was
chosen over `lower()` because it detects broader Unicode case equivalence (for
example, German `ß` and `ss`). Collision keys are advisory for reporting; they
never change the canonical stored text.

## Risks / Trade-offs

- [Rejecting NFD surprises callers that expected normalization] → document the
  error and normalize at the UI/input boundary in a later change.
- [Case-folded keys can report collisions for names the filesystem treats
  differently] → this is deliberate: the vault must refuse ambiguous names on
  case-insensitive filesystems too.
- [`str.isalnum()` accepts some Unicode numeric characters that may look unusual]
  → they satisfy the letters/digits rule; tests cover the documented examples.
- [`VaultPath` allows filenames that are not valid page names] → this is
  intentional because attachments are not pages; page paths use `Slug`.
- [Value objects are not yet wired into the app] → later changes consume them;
  this change is additive and leaves the app runnable.

## Migration Plan

1. Add the domain package and value objects.
2. Add domain tests for validation, relationships, collisions, and path safety.
3. Add a dependency-boundary test that imports the package without GTK.
4. Run `hatch check` and `hatch test --cover`.
5. Rollback is a normal revert; no files or user data are migrated.

## Open Questions

None.
