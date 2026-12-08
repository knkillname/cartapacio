# Proposal

## Why

Front matter can now carry aliases and redirects, but nothing uses them. A link to
an alias is reported as broken, and opening a redirect page shows the redirect
instead of its canonical target. Readers need alternate names to find pages and
redirects to behave predictably, without changing the Markdown contract.

## What Changes

- Resolve standard Markdown links against case-insensitive page aliases.
- Keep alias collisions deterministic, pick one winner, and report every claim.
- Follow front-matter redirects when a page opens.
- Detect redirect cycles and broken redirect targets with an error instead of a
  loop.
- Show aliases in Page Information and What Links Here.
- Report alias collisions and broken redirects as visible diagnostics.
- Add a `cartapacio.debug aliases` command with deterministic output.
- Keep the raw front matter and document bytes untouched.

## Capabilities

### New Capabilities

- `aliases-and-redirects`: Alias resolution, collision reporting, redirect
  following, cycle detection, diagnostics, and debug output.

### Modified Capabilities

- `markdown-links`: Link target classification now resolves destinations
  against page aliases after real page, asset, and directory targets.

## Impact

- `src/cartapacio/domain/links/resolver.py`: alias index and lookup.
- `src/cartapacio/domain/links/navigation.py`: redirect resolution and link
  diagnostics.
- `src/cartapacio/window.py`: alias-aware preview links, redirect navigation,
  redirect error dialogs, Page Information warnings.
- `src/cartapacio/backlinksdialog.py`: aliases in What Links Here.
- `src/cartapacio/pageinfodialog.py`: link warnings.
- `src/cartapacio/debug.py`: the `aliases` subcommand.
- Tests and documentation.
- No new dependency and no schema change.
