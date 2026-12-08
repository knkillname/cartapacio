# 🔀 Aliases and redirect internals

:::{admonition} ⚡ TL;DR
`VaultIndex` owns alias keys and collisions, so `LinkResolver` resolves aliases
with the same rules everywhere. `NavigationIndex` follows redirect chains and
reports typed problems. The window resolves redirects before recording history.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `AliasKey` | Normalize an alias for case-insensitive lookup |
| `AliasCollision` | A shared alias and every claiming page |
| `VaultIndex` | Page, asset, directory, and alias lookups |
| `NavigationIndex` | Redirect chains, problems, and per-page warnings |
| `Redirect` | Source, final target, problem, chain, and raw destination |

All of these modules are GTK-free.

## 🏷️ Alias rules

`AliasKey.normalize` trims whitespace, collapses internal whitespace, removes a
leading `./` and a trailing `.md`, strips trailing slashes, and case-folds.
Lookup tries the full normalized path and then its leaf, so an alias such as
`Start` matches a link written from inside a section.

Resolution order is fixed: a real page path, an extensionless page slug, an
asset, a directory, and only then an alias. Adding an alias can therefore never
hide real content.

Alias claims are collected while the tree is indexed. For each key, claims are
sorted by page slug; the first wins and the others become an `AliasCollision`.
Both the winner and the losers report the collision in Page Information.

## 🧭 Redirect rules

`NavigationIndex` resolves every supported page whose front matter has a
`redirect` value. It uses `LinkResolver`, so a redirect target can be a page, an
alias, or something invalid.

`RedirectProblem` covers `missing`, `external`, `not-a-page`, `cycle`,
`invalid`, and `too-long`. Chains stop after `MAX_REDIRECTS` hops. A successful
record carries the final target; a failed one carries the raw destination and
the visited chain.

## 🔄 Window integration

- `set_vault` builds `NavigationIndex` next to `LinkGraph`.
- `_navigate` resolves the redirect first, then records one history entry.
- `open_key` and preview link handling fall back to alias lookup.
- A failed redirect shows an `Adw.AlertDialog` and leaves the view unchanged.
- Autosave calls `NavigationIndex.update_page`, which reindexes that page's
  aliases and recomputes redirects.
- Page Information receives `NavigationIndex.warnings_for`, and What Links Here
  receives the page's aliases.

## 🧪 Tests

```console
hatch test -- tests/domain/test_aliases_and_redirects.py
hatch test -- tests/ui/test_aliases_and_redirects.py
hatch test -- tests/integration/test_debug_aliases.py
```

The debug output is a golden integration test. UI tests cover alias links,
redirect chains, one-entry history, cycle and missing-target dialogs, collision
warnings, and alias display in What Links Here.
