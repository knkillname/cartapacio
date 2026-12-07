# Proposal

## Why

The link scanner finds destinations but does not say what they point to. Rename
and move operations need to know whether a destination is a page, an asset, a
directory, an external URL, or a broken link before they can decide whether to
rewrite it.

## What Changes

- Add a `LinkResolver` over a scanned `VaultTree`.
- Add `LinkTarget` value objects for page, asset, directory, external, and
  broken destinations.
- Resolve destinations relative to the source page, from the vault root, and
  through `.` and `..` segments while rejecting escapes.
- Preserve fragments and query suffixes and percent-decode paths.
- Treat all URL schemes and protocol-relative URLs as external.
- Add `links --vault PATH` to `cartapacio.debug`, showing each page's links and
  resolved targets.
- Extend the vault tree with page traversal and page-namespace awareness.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `markdown-links`: add destination resolution, target classification, escape
  rejection, fragment and query preservation, and the `links` debug command.

## Impact

- New domain resolver and target value objects.
- `VaultPageEntry` learns whether it owns a namespace directory; `VaultTree`
  gains page traversal.
- `cartapacio.debug` gains a `links` subcommand.
- New domain and integration tests.
- No GTK dependency and no changes to scanning or rewriting.
